"""
Logica de negocio del modulo Usuarios. El router solo valida la entrada HTTP
y delega aqui; esto hace el servicio reutilizable (por ejemplo, desde los
tests o desde una futura tarea en segundo plano) sin pasar por FastAPI.
"""
import os
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core import email, storage
from app.core.errors import AppError
from app.core.security import (
    create_access_token,
    create_invite_token,
    create_verification_token,
    decode_invite_token,
    decode_verification_token,
    hash_password,
    verify_password,
)
from app.core.security import TokenError
from app.modules.catalogos.service import obtener_pais_canonico, resolver_ubicacion_facturacion
from app.modules.usuarios.models import (
    Administrador,
    Cliente,
    EstadoAdministrador,
    RolNombre,
    Root,
    Usuario,
)

settings = get_settings()


# =========================================================================
# Arranque: root por defecto (B1-01)
# =========================================================================

def asegurar_root_por_defecto(db: Session) -> None:
    """Crea el usuario root si no existe. Idempotente: se llama en cada
    arranque de la aplicacion (ver app/main.py)."""
    existente = db.scalar(select(Usuario).where(Usuario.rol == RolNombre.ROOT))
    if existente:
        return

    usuario = Usuario(
        rol=RolNombre.ROOT,
        usuario=settings.ROOT_ID,
        password_hash=hash_password(settings.ROOT_PASSWORD),
        activo=True,
    )
    db.add(usuario)
    db.flush()  # para tener usuario.id antes de crear la fila hija
    db.add(Root(id=usuario.id))
    db.commit()


# =========================================================================
# Login (B1-04)
# =========================================================================

def autenticar(db: Session, identificador: str, password: str) -> Usuario:
    usuario = db.scalar(
        select(Usuario).where(
            (Usuario.usuario == identificador) | (Usuario.correo == identificador)
        )
    )
    mensaje_generico = "Usuario o contrasena incorrectos."

    if usuario is None or usuario.password_hash is None:
        raise AppError(mensaje_generico, status_code=status.HTTP_401_UNAUTHORIZED, code="credenciales_invalidas")

    if usuario.rol == RolNombre.ADMINISTRADOR and usuario.administrador and usuario.administrador.estado == EstadoAdministrador.PENDIENTE:
        raise AppError(
            "Esta cuenta de administrador aun no ha completado su registro.",
            status_code=status.HTTP_401_UNAUTHORIZED,
            code="administrador_pendiente",
        )

    if not usuario.activo:
        raise AppError(mensaje_generico, status_code=status.HTTP_401_UNAUTHORIZED, code="credenciales_invalidas")

    if not verify_password(password, usuario.password_hash):
        raise AppError(mensaje_generico, status_code=status.HTTP_401_UNAUTHORIZED, code="credenciales_invalidas")

    return usuario


def generar_token(usuario: Usuario) -> str:
    return create_access_token(
        subject=str(usuario.id),
        rol=usuario.rol.value,
        extra_claims={"token_version": usuario.token_version},
    )


# =========================================================================
# Registro de cliente (B1-05)
# =========================================================================

def _validar_unicidad(db: Session, *, dni: str | None, correo: str, nombre_usuario: str, excluir_id: int | None = None) -> None:
    fields: dict[str, str] = {}

    query_correo = select(Usuario).where(Usuario.correo == correo)
    query_usuario = select(Usuario).where(Usuario.usuario == nombre_usuario)
    if excluir_id is not None:
        query_correo = query_correo.where(Usuario.id != excluir_id)
        query_usuario = query_usuario.where(Usuario.id != excluir_id)

    if db.scalar(query_correo):
        fields["correo"] = "Ya existe una cuenta con este correo."
    if db.scalar(query_usuario):
        fields["usuario"] = "Este nombre de usuario ya esta en uso."
    if dni:
        query_dni = select(Usuario).where(Usuario.dni == dni)
        if excluir_id is not None:
            query_dni = query_dni.where(Usuario.id != excluir_id)
        if db.scalar(query_dni):
            fields["dni"] = "Ya existe una cuenta con este documento."

    if fields:
        raise AppError(
            "Alguno de los datos ya esta registrado.",
            status_code=status.HTTP_409_CONFLICT,
            code="dato_duplicado",
            fields=fields,
        )


def _detectar_formato_imagen(contenido: bytes) -> str | None:
    """Detecta el formato de imagen por los magic bytes (cabecera del archivo).

    Devuelve la extension ('.jpg' / '.png') o None si no es un formato soportado.
    Nunca se confia en `content_type` del cliente: puede ser falsificado.
    """
    if contenido.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if contenido.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    return None


def guardar_imagen_perfil(imagen: UploadFile | None, contenido: bytes | None) -> str | None:
    if imagen is None or not contenido:
        return None

    # Valida los magic bytes del contenido real, no el content_type del cliente (A3).
    extension = _detectar_formato_imagen(contenido)
    if extension is None:
        raise AppError(
            "La imagen de perfil debe ser JPG o PNG.",
            code="imagen_invalida",
            fields={"imagen": "Formato no soportado o archivo corrupto."},
        )
    if len(contenido) > settings.MAX_IMAGE_SIZE_BYTES:
        raise AppError(
            "La imagen de perfil no puede superar 2 MB.",
            code="imagen_invalida",
            fields={"imagen": "Archivo demasiado grande."},
        )

    nombre_archivo = f"{uuid.uuid4().hex}{extension}"

    # En la nube el disco es efimero: la foto va al bucket privado de Supabase.
    if settings.supabase_configurado:
        try:
            return storage.subir_imagen(contenido, nombre_archivo, imagen.content_type or "application/octet-stream")
        except storage.StorageError as exc:
            raise AppError(
                "No se pudo guardar la imagen de perfil. Intenta de nuevo en unos minutos.",
                status_code=status.HTTP_502_BAD_GATEWAY,
                code="imagen_no_disponible",
                fields={"imagen": "El almacenamiento no esta disponible."},
            ) from exc

    os.makedirs(settings.PERFILES_DIR, exist_ok=True)
    ruta = os.path.join(settings.PERFILES_DIR, nombre_archivo)
    with open(ruta, "wb") as f:
        f.write(contenido)
    # En Windows os.path.join usa '\\'; se guarda siempre con '/' para que la
    # URL publica (/static/perfiles/...) funcione en cualquier sistema.
    return ruta.replace("\\", "/")


def registrar_cliente(db: Session, datos: dict, ruta_imagen: str | None) -> Usuario:
    _validar_unicidad(db, dni=datos["dni"], correo=datos["correo"], nombre_usuario=datos["usuario"])

    pais = obtener_pais_canonico(db, datos.get("lugar_nacimiento") or "")
    if pais is None:
        raise AppError(
            "El lugar de nacimiento no es válido. Debes seleccionarlo de la lista de países.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code="lugar_nacimiento_invalido",
            fields={"lugar_nacimiento": "No es un país válido o no está habilitado."},
        )

    ubicacion = resolver_ubicacion_facturacion(
        db,
        datos.get("pais_facturacion"),
        datos.get("departamento_facturacion"),
        datos.get("ciudad_facturacion"),
    )

    usuario = Usuario(
        rol=RolNombre.CLIENTE,
        usuario=datos["usuario"],
        correo=datos["correo"],
        password_hash=hash_password(datos["password"]),
        dni=datos["dni"],
        nombres=datos["nombres"],
        apellidos=datos["apellidos"],
        fecha_nacimiento=datos["fecha_nacimiento"],
        lugar_nacimiento=pais.nombre,
        id_pais_facturacion=ubicacion.id_pais if ubicacion else None,
        id_departamento_facturacion=ubicacion.id_departamento if ubicacion else None,
        id_ciudad_facturacion=ubicacion.id_ciudad if ubicacion else None,
        direccion_facturacion=datos["direccion_facturacion"],
        genero=datos["genero"],
        telefono=datos.get("telefono"),
        imagen_perfil=ruta_imagen,
        activo=True,
    )
    db.add(usuario)
    db.flush()
    db.add(Cliente(id=usuario.id))
    db.commit()
    db.refresh(usuario)
    return usuario


# =========================================================================
# Perfil (/me) (B1-06, B1-07)
# =========================================================================

def _exigir_no_root(usuario: Usuario) -> None:
    """El root solo tiene Id y contrasena (R17-R19): sin datos personales ni correo.
    Lo unico que gestiona de su perfil es cambiar su contrasena."""
    if usuario.rol == RolNombre.ROOT:
        raise AppError(
            "El root solo puede cambiar su contrasena; no tiene datos personales ni correo.",
            status_code=status.HTTP_403_FORBIDDEN,
            code="root_solo_password",
        )


def actualizar_perfil(db: Session, usuario: Usuario, cambios: dict, ruta_imagen: str | None = None) -> Usuario:
    _exigir_no_root(usuario)

    # La ubicacion de facturacion se valida como cadena completa ANTES de
    # aplicar cualquier otro cambio, para no dejar el perfil a medias.
    claves_ubicacion = ("pais_facturacion", "departamento_facturacion", "ciudad_facturacion")
    if any(cambios.get(campo) for campo in claves_ubicacion):
        ubicacion = resolver_ubicacion_facturacion(
            db, *(cambios.get(campo) for campo in claves_ubicacion)
        )
        if ubicacion is not None:
            usuario.id_pais_facturacion = ubicacion.id_pais
            usuario.id_departamento_facturacion = ubicacion.id_departamento
            usuario.id_ciudad_facturacion = ubicacion.id_ciudad

    # El documento nunca se toca aqui (ya lo garantiza el schema PerfilUpdate,
    # que no expone ese campo); el correo tampoco (ver solicitar_cambio_correo).
    for campo, valor in cambios.items():
        if valor is None or campo in claves_ubicacion:
            continue
        if campo == "lugar_nacimiento":
            pais = obtener_pais_canonico(db, valor)
            if pais is None:
                raise AppError(
                    "El lugar de nacimiento no es válido. Debes seleccionarlo de la lista de países.",
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    code="lugar_nacimiento_invalido",
                    fields={"lugar_nacimiento": "No es un país válido o no está habilitado."},
                )
            setattr(usuario, campo, pais.nombre)
            continue
        setattr(usuario, campo, valor)
    if ruta_imagen:
        usuario.imagen_perfil = ruta_imagen
    db.commit()
    db.refresh(usuario)
    return usuario


def cambiar_password(db: Session, usuario: Usuario, actual: str, nueva: str) -> None:
    if not usuario.password_hash or not verify_password(actual, usuario.password_hash):
        raise AppError(
            "La contrasena actual no es correcta.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="password_incorrecta",
            fields={"password_actual": "No coincide con la contrasena registrada."},
        )
    usuario.password_hash = hash_password(nueva)
    usuario.token_version += 1
    db.commit()


def solicitar_cambio_correo(db: Session, usuario: Usuario, correo_nuevo: str, password_actual: str) -> None:
    _exigir_no_root(usuario)
    if not usuario.password_hash or not verify_password(password_actual, usuario.password_hash):
        raise AppError(
            "La contrasena actual no es correcta.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="password_incorrecta",
            fields={"password_actual": "No coincide con la contrasena registrada."},
        )
    if db.scalar(select(Usuario).where(Usuario.correo == correo_nuevo, Usuario.id != usuario.id)):
        raise AppError(
            "Ya existe una cuenta con ese correo.",
            status_code=status.HTTP_409_CONFLICT,
            code="dato_duplicado",
            fields={"correo_nuevo": "Ya esta en uso."},
        )

    usuario.correo_pendiente = correo_nuevo
    db.commit()

    token = create_verification_token(usuario_id=usuario.id, expire_hours=48)
    email.enviar_verificacion_cambio_correo(correo_nuevo=correo_nuevo, token=token)


def verificar_cambio_correo(db: Session, token: str) -> Usuario:
    try:
        usuario_id = decode_verification_token(token)
    except TokenError as exc:
        raise AppError(
            "El enlace de verificacion no es valido o ha expirado.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="token_invalido",
        ) from exc

    usuario = db.get(Usuario, usuario_id)
    if usuario is None or not usuario.correo_pendiente:
        raise AppError(
            "No hay un cambio de correo pendiente para este enlace.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="sin_cambio_pendiente",
        )

    usuario.correo = usuario.correo_pendiente
    usuario.correo_pendiente = None
    db.commit()
    db.refresh(usuario)
    return usuario


# =========================================================================
# Root: administradores (B1-08)
# =========================================================================

def crear_administrador(db: Session, root: Usuario, correo: str, nombre: str) -> Usuario:
    if db.scalar(select(Usuario).where(Usuario.correo == correo)):
        raise AppError(
            "Ya existe una cuenta con ese correo.",
            status_code=status.HTTP_409_CONFLICT,
            code="dato_duplicado",
            fields={"correo": "Ya esta en uso."},
        )

    usuario = Usuario(rol=RolNombre.ADMINISTRADOR, correo=correo, activo=True)
    db.add(usuario)
    db.flush()

    token = create_invite_token(administrador_id=usuario.id, expire_hours=settings.ADMIN_INVITE_EXPIRE_HOURS)
    expira_en = datetime.now(timezone.utc) + timedelta(hours=settings.ADMIN_INVITE_EXPIRE_HOURS)
    admin = Administrador(
        id=usuario.id,
        estado=EstadoAdministrador.PENDIENTE,
        nombre_invitacion=nombre,
        invitado_por_id=root.id,
        token_invitacion=token,
        token_expira_en=expira_en,
    )
    db.add(admin)
    db.commit()
    db.refresh(usuario)

    email.enviar_invitacion_administrador(
        correo=correo, nombre=nombre, token=token, horas_vencimiento=settings.ADMIN_INVITE_EXPIRE_HOURS
    )
    return usuario


def listar_administradores(db: Session) -> list[Administrador]:
    return list(db.scalars(select(Administrador).order_by(Administrador.id)))


def eliminar_administrador(db: Session, administrador_id: int) -> None:
    usuario = db.get(Usuario, administrador_id)
    if usuario is None or usuario.rol != RolNombre.ADMINISTRADOR:
        raise AppError(
            "El administrador indicado no existe.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="no_encontrado",
        )
    db.delete(usuario)  # cascada elimina la fila hija `administrador`
    db.commit()


def validar_invitacion(db: Session, token: str) -> Administrador:
    """Comprueba el enlace de invitacion SIN consumirlo (GET /auth/completar-registro).
    410 = vencido o ya usado, 404 = no existe; el front muestra 'Enlace no valido'."""
    try:
        administrador_id = decode_invite_token(token)
    except TokenError as exc:
        raise AppError(
            "El enlace de invitacion no es valido o ha vencido.",
            status_code=status.HTTP_410_GONE,
            code="invitacion_vencida",
        ) from exc

    admin = db.get(Administrador, administrador_id)
    if admin is None:
        raise AppError("La invitacion no existe.", status_code=status.HTTP_404_NOT_FOUND, code="no_encontrado")
    if admin.estado != EstadoAdministrador.PENDIENTE or admin.token_invitacion != token:
        raise AppError(
            "Esta invitacion ya fue utilizada o fue reemplazada.",
            status_code=status.HTTP_410_GONE,
            code="invitacion_usada",
        )
    return admin


def completar_registro_administrador(db: Session, datos: dict, ruta_imagen: str | None) -> Usuario:
    try:
        administrador_id = decode_invite_token(datos["token"])
    except TokenError as exc:
        raise AppError(
            "El enlace de invitacion no es valido o ha expirado.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="token_invalido",
        ) from exc

    usuario = db.get(Usuario, administrador_id)
    if usuario is None or usuario.rol != RolNombre.ADMINISTRADOR or usuario.administrador is None:
        raise AppError("La invitacion no corresponde a un administrador valido.", code="token_invalido")
    if usuario.administrador.estado != EstadoAdministrador.PENDIENTE:
        raise AppError(
            "Esta invitacion ya fue utilizada.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="invitacion_usada",
        )
    if usuario.administrador.token_invitacion != datos["token"]:
        raise AppError("El enlace de invitacion no es valido.", code="token_invalido")

    # El correo ya viene fijado desde la invitacion; se permite confirmarlo
    # de nuevo en el formulario pero se valida que coincida con esa cuenta.
    _validar_unicidad(db, dni=datos["dni"], correo=usuario.correo, nombre_usuario=datos["usuario"], excluir_id=usuario.id)

    pais = obtener_pais_canonico(db, datos.get("lugar_nacimiento") or "")
    if pais is None:
        raise AppError(
            "El lugar de nacimiento no es válido. Debes seleccionarlo de la lista de países.",
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code="lugar_nacimiento_invalido",
            fields={"lugar_nacimiento": "No es un país válido o no está habilitado."},
        )

    usuario.usuario = datos["usuario"]
    usuario.password_hash = hash_password(datos["password"])
    usuario.dni = datos["dni"]
    usuario.nombres = datos["nombres"]
    usuario.apellidos = datos["apellidos"]
    usuario.fecha_nacimiento = datos["fecha_nacimiento"]
    ubicacion = resolver_ubicacion_facturacion(
        db,
        datos.get("pais_facturacion"),
        datos.get("departamento_facturacion"),
        datos.get("ciudad_facturacion"),
    )
    usuario.lugar_nacimiento = pais.nombre
    usuario.id_pais_facturacion = ubicacion.id_pais if ubicacion else None
    usuario.id_departamento_facturacion = ubicacion.id_departamento if ubicacion else None
    usuario.id_ciudad_facturacion = ubicacion.id_ciudad if ubicacion else None
    usuario.direccion_facturacion = datos["direccion_facturacion"]
    usuario.genero = datos["genero"]
    usuario.telefono = datos.get("telefono")
    if ruta_imagen:
        usuario.imagen_perfil = ruta_imagen

    usuario.administrador.estado = EstadoAdministrador.ACTIVO
    usuario.administrador.token_invitacion = None
    usuario.administrador.token_expira_en = None

    db.commit()
    db.refresh(usuario)
    return usuario
