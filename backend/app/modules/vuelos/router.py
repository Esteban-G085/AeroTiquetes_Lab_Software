"""
Ciudades y administracion de vuelos (HU5 catalogo, HU18 y HU19).

Lectura (B2-06, B2-07) y programacion (B2-05) sobre la base de datos.

Contrato: `frontend/docs/CONTRATO_VUELOS.md`.
"""
from fastapi import APIRouter, BackgroundTasks, Body, Depends, Query, status

from app.core.deps import DbSession, require_roles
from app.core.errors import AppError
from app.modules.tiquetes.schemas import CancelacionVueloOut, afectado_de
from app.modules.vuelos import service
from app.modules.vuelos.models import EstadoVuelo
from app.modules.vuelos.schemas import (
    AsientoOut,
    CiudadOut,
    ListaCiudades,
    PaginaVuelos,
    PromocionIn,
    PromocionEditar, PromocionHistorialOut,
    UsoCiudad,
    VueloCancelar,
    VueloCrear,
    VueloEditar,
    VueloOut,
    vuelo_con_tiquetes_vendidos,
)

router = APIRouter()

# Solo administradores.
_SOLO_ADMIN = Depends(require_roles("administrador"))


# ---------------------------------------------------------------------------
# Publico
# ---------------------------------------------------------------------------
@router.get("/ciudades", response_model=ListaCiudades, tags=["Ciudades"])
def listar_ciudades(db: DbSession, uso: UsoCiudad | None = None):
    """Catalogo de ciudades para poblar los selects (publico), en orden alfabetico.

    - sin `uso`: todas las ciudades.
    - `uso=nacional`: las capitales de departamento.
    - `uso=internacional`: las ciudades con `grupo_internacional` (`colombia` o `exterior`).
    """
    ciudades = service.listar_ciudades(db, uso)
    return ListaCiudades(items=[CiudadOut.model_validate(c) for c in ciudades])


# ---------------------------------------------------------------------------
# Administrador
# ---------------------------------------------------------------------------
@router.get(
    "/admin/vuelos",
    response_model=PaginaVuelos,
    tags=["Administracion de vuelos"],
    dependencies=[_SOLO_ADMIN],
)
def listar_vuelos_admin(
    db: DbSession,
    estado: EstadoVuelo | None = None,
    origen: str | None = Query(None, description="Codigo de ciudad, ej. BOG"),
    destino: str | None = Query(None, description="Codigo de ciudad, ej. MDE"),
    pagina: int = Query(1, ge=1),
):
    """Panel del administrador (HU19): todos los vuelos, el de salida mas reciente primero.

    Filtros opcionales: `estado`, `origen`, `destino`.
    """
    total, vuelos = service.listar_vuelos_admin(db, estado=estado, origen=origen, destino=destino, pagina=pagina)
    ids = [v.id for v in vuelos]
    conteo = service.contar_tiquetes_vendidos(db, ids)
    items = [vuelo_con_tiquetes_vendidos(v, conteo.get(v.id, 0)) for v in vuelos]
    return PaginaVuelos(total=total, pagina=pagina, tamano=service.TAMANO_PAGINA, items=items)


@router.get(
    "/admin/vuelos/realizados",
    response_model=PaginaVuelos,
    tags=["Administracion de vuelos"],
    dependencies=[_SOLO_ADMIN],
)
def listar_vuelos_realizados(
    db: DbSession,
    estado: EstadoVuelo | None = Query(None, description="`sucedido` o `realizado`; sin valor, ambos"),
    origen: str | None = Query(None, description="Codigo de ciudad, ej. BOG"),
    destino: str | None = Query(None, description="Codigo de ciudad, ej. MDE"),
    pagina: int = Query(1, ge=1),
):
    """Vuelos realizados (HU14): los que estan en estado `sucedido` o `realizado`, el mas reciente primero.

    Antes de listar se actualizan los estados por el paso del tiempo (`programado` -> `sucedido` ->
    `realizado`). No se marcan a mano: `PUT /admin/vuelos/{id}` solo edita datos y `PATCH .../cancelar`
    solo cancela; `sucedido`/`realizado` los decide el backend por la hora (HU14).
    """
    if estado is not None and estado not in (EstadoVuelo.SUCEDIDO, EstadoVuelo.REALIZADO):
        raise AppError(
            "Los datos enviados no son validos.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code="validacion",
            fields={"query.estado": "Solo se permite `sucedido` o `realizado`."},
        )
    service.sincronizar_estados(db)
    total, vuelos = service.listar_vuelos_realizados(db, estado=estado, origen=origen, destino=destino, pagina=pagina)
    ids = [v.id for v in vuelos]
    conteo = service.contar_tiquetes_vendidos(db, ids)
    items = [vuelo_con_tiquetes_vendidos(v, conteo.get(v.id, 0)) for v in vuelos]
    return PaginaVuelos(total=total, pagina=pagina, tamano=service.TAMANO_PAGINA, items=items)


@router.get(
    "/admin/vuelos/{id}",
    response_model=VueloOut,
    tags=["Administracion de vuelos"],
    dependencies=[_SOLO_ADMIN],
)
def consultar_vuelo_admin(id: int, db: DbSession):
    """Detalle de solo lectura de un vuelo (HU19). 404 si no existe."""
    vuelo = service.consultar_vuelo(db, id)
    if vuelo is None:
        raise AppError("El vuelo no existe.", status_code=status.HTTP_404_NOT_FOUND, code="vuelo_no_encontrado")
    conteo = service.contar_tiquetes_vendidos(db, [vuelo.id])
    return vuelo_con_tiquetes_vendidos(vuelo, conteo.get(vuelo.id, 0))


@router.get(
    "/admin/vuelos/{id}/asientos",
    response_model=list[AsientoOut],
    tags=["Administracion de vuelos"],
    dependencies=[Depends(require_roles("cliente", "administrador"))],
)
def listar_asientos_vuelo(id: int, db: DbSession):
    """Lista los asientos individuales de un vuelo con su estado (disponible/ocupado)."""
    vuelo = service.consultar_vuelo(db, id)
    if vuelo is None:
        raise AppError("El vuelo no existe.", status_code=status.HTTP_404_NOT_FOUND, code="vuelo_no_encontrado")
    return service.obtener_asientos_vuelo(db, id)


@router.put(
    "/admin/vuelos/{id}",
    response_model=VueloOut,
    tags=["Administracion de vuelos"],
    dependencies=[_SOLO_ADMIN],
)
def editar_vuelo(id: int, datos: VueloEditar, db: DbSession):
    """Edita un vuelo (HU12): fecha, hora (de Colombia), origen, destino, duracion y costo.

    * Solo se editan los vuelos `programado` (409 `vuelo_no_editable`).
    * Mismas reglas que al programar (422 `validacion` con `error.fields`). El tipo se deduce de las ciudades.
    * El `estado` NO se puede cambiar aqui: se usa `PATCH /admin/vuelos/{id}/cancelar` (HU13) o el
      paso automatico a sucedido/realizado por el tiempo (HU14).
    * El codigo no cambia; la llegada se recalcula.
    """
    vuelo = service.editar_vuelo(db, id, datos)
    conteo = service.contar_tiquetes_vendidos(db, [vuelo.id])
    return vuelo_con_tiquetes_vendidos(vuelo, conteo.get(vuelo.id, 0))


@router.patch(
    "/admin/vuelos/{id}/cancelar",
    response_model=CancelacionVueloOut,
    tags=["Administracion de vuelos"],
    dependencies=[_SOLO_ADMIN],
)
def cancelar_vuelo(id: int, db: DbSession, datos: VueloCancelar = Body(default=VueloCancelar())):
    """Cancela un vuelo `programado` (HU13, HU26): pasa a `cancelado` y devuelve `{ vuelo, afectados }`.

    NO reintegra automaticamente (D7): cada tiquete vendido o reservado queda con `decision_cancelacion =
    pendiente` y el administrador lo reubica o reintegra uno por uno (`POST /admin/tiquetes/{id}/reubicar` o
    `/reintegrar`). Si hay tiquetes vendidos, `causa` es obligatoria (codigo de `MotivoCancelacion`). 404 si no
    existe; 409 si ya esta cancelado o ya salio; 422 si falta la causa o no es valida.
    """
    from app.modules.tiquetes import service as tiquetes_service

    vuelo = service.cancelar_vuelo(db, id, datos.causa, datos.motivo)
    conteo = service.contar_tiquetes_vendidos(db, [vuelo.id])
    return CancelacionVueloOut(
        vuelo=vuelo_con_tiquetes_vendidos(vuelo, conteo.get(vuelo.id, 0)),
        afectados=[afectado_de(t) for t in tiquetes_service.afectados_de_vuelo(db, vuelo.id)],
    )


@router.post(
    "/admin/vuelos/{id}/promocion",
    response_model=PromocionHistorialOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Administracion de vuelos"],
)
def aplicar_promocion(id: int, datos: PromocionIn, db: DbSession, background_tasks: BackgroundTasks, administrador=Depends(require_roles("administrador"))):
    """Aplica una promocion (HU25): descuento entero de 1 a 100 sobre la tarifa vigente de un vuelo programado.
    Reemplaza la promocion activa anterior (queda inactiva). Vale hasta la salida; no cambia `costo` ni los tiquetes ya vendidos."""
    from app.modules.noticias.promociones_email import notificar_promocion
    nueva = service.aplicar_promocion(db, id, datos.porcentaje, administrador.id)
    background_tasks.add_task(notificar_promocion, nueva.id)
    return service.promocion_historial_schema(nueva, service._vuelo_o_404(db, id))


@router.delete(
    "/admin/vuelos/{id}/promocion",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["Administracion de vuelos"],
    dependencies=[_SOLO_ADMIN],
)
def quitar_promocion(id: int, db: DbSession):
    """Desactiva la promocion activa del vuelo (no la borra). 404 si no tiene ninguna."""
    service.quitar_promocion(db, id)


@router.post(
    "/admin/vuelos",
    response_model=VueloOut,
    status_code=status.HTTP_201_CREATED,
    tags=["Administracion de vuelos"],
)
def programar_vuelo(
    datos: VueloCrear,
    db: DbSession,
    background_tasks: BackgroundTasks,
    administrador=Depends(require_roles("administrador")),
):
    """Programa un vuelo (HU18) y lo guarda.

    El administrador solo digita tipo, origen, destino, fecha, hora (hora de Colombia), duracion y
    costo. El sistema genera el codigo `AT-####`, la llegada (salida + duracion), los cupos por
    tipo y el estado `programado`, y registra al administrador que lo programo.

    Reglas (422 `validacion`, con el mensaje en `error.fields`): origen distinto de destino; fecha
    y hora futuras; nacional = dos capitales de departamento; internacional = una ciudad del grupo
    `colombia` y una del `exterior`, en cualquier sentido.
    """
    vuelo = service.programar_vuelo(db, datos, administrador.id)
    respuesta = VueloOut.model_validate(vuelo)
    for gancho in service.TRAS_PROGRAMAR_VUELO:
        background_tasks.add_task(gancho, vuelo.id)
    return respuesta



@router.get("/admin/vuelos/{id}/promociones", response_model=list[PromocionHistorialOut], dependencies=[_SOLO_ADMIN])
def historial_promociones(id:int, db:DbSession):
    return service.historial_promociones(db,id)

@router.put("/admin/vuelos/{id}/promocion/{promocion_id}", response_model=PromocionHistorialOut)
def editar_promocion(id:int,promocion_id:int,datos:PromocionEditar,db:DbSession,admin=Depends(require_roles("administrador"))):
    nueva = service.aplicar_promocion(db, id, datos.porcentaje, admin.id, promocion_id=promocion_id)
    return service.promocion_historial_schema(nueva, service._vuelo_o_404(db, id))

@router.delete("/admin/vuelos/{id}/promocion/{promocion_id}",status_code=204,dependencies=[_SOLO_ADMIN])
def eliminar_promocion(id:int,promocion_id:int,db:DbSession):
    service.eliminar_promocion(db,id,promocion_id)
