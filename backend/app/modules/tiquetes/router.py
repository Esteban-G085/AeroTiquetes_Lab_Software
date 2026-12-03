"""
Tiquetes, sillas, check-in y decisiones por cancelacion de vuelo (Sprint 3).

Cliente dueno del tiquete:
    GET   /tiquetes/{id}                       consultar el tiquete                         HU36
    GET   /tiquetes/{id}/asientos              mapa de sillas (150 / 250)                   HU37
    PATCH /tiquetes/{id}/silla                 cambiar la silla UNA vez, antes del check-in HU37
    POST  /tiquetes/{id}/check-in              check-in (24 h -> 1 h antes) y pasabordo     HU34
    GET   /tiquetes/{id}/pasabordo             pasabordo en PDF                             HU34
Publico (visitante, sin sesion):
    POST  /check-in/rapido/validar             codigo de reserva + documento                HU35
    GET   /check-in/rapido/asientos            mapa de sillas                               HU38
    POST  /check-in/rapido/confirmar           check-in (con silla opcional)                HU35/HU38
    POST  /check-in/rapido/pasabordo           descargar el pasabordo en PDF                (pregunta 5 de F1)
Administrador:
    GET   /admin/vuelos/{id}/afectados         tiquetes del vuelo cancelado y su decision   HU26
    GET   /admin/vuelos/{id}/alternativas      vuelos a los que reubicar (?tiquete_id=)     HU27
    POST  /admin/tiquetes/{id}/reubicar        reubicar a un pasajero                       HU27
    POST  /admin/tiquetes/{id}/reintegrar      reintegrar el valor pagado                   HU28
"""
from fastapi import APIRouter, BackgroundTasks, Body, Depends, Query, Request, Response

from app.core.deps import DbSession, get_current_user_optional, require_roles
from app.core.rate_limit import rate_limite_checkin_rapido
from app.modules.compras.schemas import PasabordoOut, TiqueteOut
from app.modules.tiquetes import notificaciones, pdf, service
from app.modules.tiquetes.schemas import (
    AfectadoOut,
    AlternativaOut,
    afectado_de,
    AsientoMapaOut,
    CambioSillaIn,
    CheckInIn,
    CheckInOut,
    RapidoConfirmarIn,
    RapidoIn,
    ReubicarIn,
    normalizar_codigo,
    normalizar_documento,
)

router = APIRouter()

_cliente = Depends(require_roles("cliente"))
_admin = Depends(require_roles("administrador"))
# Check-in rapido: publico, pero la sesion (si viene) permite reconocer al dueno del tiquete.
_cliente_opcional = Depends(get_current_user_optional)


def _id_cliente(usuario) -> int | None:
    return usuario.id if usuario is not None else None


def _pdf(pasabordo) -> Response:
    return Response(
        content=pdf.generar_pasabordo(pasabordo),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="pasabordo-{pasabordo.codigo}.pdf"'},
    )


def _resultado(t, pasabordo) -> CheckInOut:
    return CheckInOut(tiquete=TiqueteOut.model_validate(t), pasabordo=PasabordoOut.model_validate(pasabordo))


# ----------------------------------------------------------------------------- cliente
@router.get("/tiquetes/{id_tiquete}", response_model=TiqueteOut, tags=["Tiquetes"])
def consultar_tiquete(id_tiquete: int, db: DbSession, cliente=_cliente):
    """Detalle de un tiquete propio: vuelo, clase, silla, estado, check-in y pasabordo (vigente o anulado)."""
    return service.tiquete_del_cliente(db, cliente.id, id_tiquete)


@router.get("/tiquetes/{id_tiquete}/asientos", response_model=list[AsientoMapaOut], tags=["Tiquetes"])
def mapa_de_asientos(id_tiquete: int, db: DbSession, cliente=_cliente):
    """Mapa del vuelo del tiquete con los estados visuales: disponible, no_disponible, reservada y mia."""
    return service.mapa_asientos(db, service.tiquete_del_cliente(db, cliente.id, id_tiquete))


@router.patch("/tiquetes/{id_tiquete}/silla", response_model=TiqueteOut, tags=["Tiquetes"])
def cambiar_silla(id_tiquete: int, datos: CambioSillaIn, db: DbSession, cliente=_cliente):
    """Cambia la silla (HU37). Un solo cambio por tiquete y solo antes del check-in; la silla debe estar
    libre y ser de la clase del tiquete. 409 si el cambio ya se uso, si hay check-in o si la silla se ocupo."""
    return service.cambiar_silla(db, cliente.id, id_tiquete, datos.asiento_id)


@router.post("/tiquetes/{id_tiquete}/check-in", response_model=CheckInOut, tags=["Check-in"])
def hacer_checkin(
    id_tiquete: int, db: DbSession, tareas: BackgroundTasks, cliente=_cliente, datos: CheckInIn | None = Body(default=None)
):
    """Check-in (HU34): solo tiquetes `comprado`, desde 24 h hasta 1 h antes de la salida. Genera el pasabordo y
    lo envia por correo. `asiento_id` (opcional) elige otra silla en el mismo paso y cuenta como el unico cambio."""
    t = service.tiquete_del_cliente(db, cliente.id, id_tiquete)
    pasabordo = service.hacer_checkin(db, t, datos.asiento_id if datos else None)
    notificaciones.programar_pasabordo(db, tareas, t, pasabordo, cliente.correo)
    return _resultado(t, pasabordo)


@router.get(
    "/tiquetes/{id_tiquete}/pasabordo", tags=["Check-in"], response_class=Response,
    responses={200: {"content": {"application/pdf": {}}, "description": "Pasabordo en PDF"}},
)
def descargar_pasabordo(id_tiquete: int, db: DbSession, cliente=_cliente):
    """Descarga el pasabordo vigente en PDF. 404 si aun no hizo check-in; 409 si esta anulado."""
    t = service.tiquete_del_cliente(db, cliente.id, id_tiquete)
    return _pdf(service.pasabordo_vigente(db, t))


# ----------------------------------------------------------------------------- check-in rapido (publico)
@router.post("/check-in/rapido/validar", response_model=TiqueteOut, tags=["Check-in rapido"])
@router.post("/check-in/rapido/validar", response_model=TiqueteOut, tags=["Check-in rapido"])
def validar_checkin_rapido(request: Request, datos: RapidoIn, db: DbSession, usuario=_cliente_opcional):
    """Valida codigo de reserva + documento (se normalizan espacios, puntos y guiones) y devuelve el tiquete.
    404 igual si no existe o no coinciden. 409 si es una reserva sin pagar, esta cancelado o el vuelo ya no esta disponible.
    Con sesion iniciada, el dueno puede validar solo con el codigo: si el documento no coincide se busca entre sus tiquetes."""
    cliente_ip = request.client.host if request.client else "desconocido"
    rate_limite_checkin_rapido(cliente_ip)
    return service.localizar_tiquete_rapido(db, datos.codigo_reserva, datos.documento, _id_cliente(usuario))


@router.get("/check-in/rapido/asientos", response_model=list[AsientoMapaOut], tags=["Check-in rapido"])
def asientos_checkin_rapido(
    request: Request, db: DbSession, codigo_reserva: str = Query(min_length=4), documento: str = Query(min_length=3),
    usuario=_cliente_opcional,
):
    """Mapa de sillas del tiquete validado (mismo formato que `GET /tiquetes/{id}/asientos`)."""
    cliente_ip = request.client.host if request.client else "desconocido"
    rate_limite_checkin_rapido(cliente_ip)
    t = service.localizar_tiquete_rapido(
        db, normalizar_codigo(codigo_reserva), normalizar_documento(documento), _id_cliente(usuario)
    )
    return service.mapa_asientos(db, t)


@router.post("/check-in/rapido/confirmar", response_model=CheckInOut, tags=["Check-in rapido"])
def confirmar_checkin_rapido(
    request: Request, datos: RapidoConfirmarIn, db: DbSession, tareas: BackgroundTasks, usuario=_cliente_opcional,
):
    """Confirma el check-in sin sesion. Mismas reglas de ventana y estado que el check-in con sesion; el
    pasabordo se envia al correo del viajero."""
    cliente_ip = request.client.host if request.client else "desconocido"
    rate_limite_checkin_rapido(cliente_ip)
    t = service.localizar_tiquete_rapido(db, datos.codigo_reserva, datos.documento, _id_cliente(usuario))
    pasabordo = service.hacer_checkin(db, t, datos.asiento_id)
    notificaciones.programar_pasabordo(db, tareas, t, pasabordo)
    return _resultado(t, pasabordo)


@router.post(
    "/check-in/rapido/pasabordo", tags=["Check-in rapido"], response_class=Response,
    responses={200: {"content": {"application/pdf": {}}, "description": "Pasabordo en PDF"}},
)
def pasabordo_checkin_rapido(
    request: Request, datos: RapidoIn, db: DbSession, usuario=_cliente_opcional,
):
    """Descarga el pasabordo en PDF con codigo de reserva + documento (el visitante no tiene sesion)."""
    cliente_ip = request.client.host if request.client else "desconocido"
    rate_limite_checkin_rapido(cliente_ip)
    t = service.localizar_tiquete_rapido(db, datos.codigo_reserva, datos.documento, _id_cliente(usuario))
    return _pdf(service.pasabordo_vigente(db, t))


# ----------------------------------------------------------------------------- administrador
@router.get("/admin/vuelos/{id_vuelo}/afectados", response_model=list[AfectadoOut], tags=["Cancelacion de vuelo"], dependencies=[_admin])
def afectados(id_vuelo: int, db: DbSession):
    """Tiquetes que el vuelo cancelado tenia vendidos o reservados, con su decision (`pendiente`, `reubicado`, `reintegrado`)."""
    return [afectado_de(t) for t in service.afectados_de_vuelo(db, id_vuelo)]


@router.get("/admin/vuelos/{id_vuelo}/alternativas", response_model=list[AlternativaOut], tags=["Cancelacion de vuelo"], dependencies=[_admin])
def alternativas(id_vuelo: int, db: DbSession, tiquete_id: int | None = Query(None, description="Tiquete a reubicar: compara con lo que pago.")):
    """Vuelos con el mismo destino, programados, con salida futura, cupo en la clase y el mismo valor pagado (D8)."""
    return [
        AlternativaOut(
            id_vuelo=v.id, codigo=v.codigo, origen=v.origen, destino=v.destino, salida_utc=v.salida_utc,
            llegada_utc=v.llegada_utc, precio=precio, cupos_disponibles=cupos,
        )
        for v, precio, cupos in service.alternativas_de_vuelo(db, id_vuelo, tiquete_id)
    ]


@router.post("/admin/tiquetes/{id_tiquete}/reubicar", response_model=TiqueteOut, tags=["Cancelacion de vuelo"])
def reubicar(id_tiquete: int, datos: ReubicarIn, db: DbSession, tareas: BackgroundTasks, admin=_admin):
    """Reubica al pasajero en un vuelo alternativo (HU27): conserva codigo y clase, asigna silla al azar,
    anula el pasabordo y avisa por correo. 409 si la decision ya se tomo."""
    anterior = service._tiquete_o_404(db, id_tiquete).vuelo.codigo
    t = service.reubicar(db, id_tiquete, datos.id_vuelo)
    from app.modules.usuarios.models import Usuario

    cliente = db.get(Usuario, t.id_cliente)
    notificaciones.programar_reubicacion(db, tareas, t, anterior, cliente.correo if cliente else None)
    return t


@router.post("/admin/tiquetes/{id_tiquete}/reintegrar", response_model=TiqueteOut, tags=["Cancelacion de vuelo"])
def reintegrar(id_tiquete: int, db: DbSession, tareas: BackgroundTasks, admin=_admin):
    """Reintegra a la billetera lo pagado (HU28), una sola vez y solo para tiquetes comprados."""
    t, monto = service.reintegrar(db, id_tiquete)
    from app.modules.usuarios.models import Usuario

    cliente = db.get(Usuario, t.id_cliente)
    notificaciones.programar_reintegro(db, tareas, t, t.vuelo.codigo, monto, cliente.correo if cliente else None)
    return t
