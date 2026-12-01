"""Regresión de servicios B2 con SQLAlchemy y SQLite, sin arrancar HTTP.

Ejecutar aisladamente con DATABASE_URL=sqlite:///:memory: y --noconftest.
La captura SMTP es exclusivamente una fixture de prueba; no certifica recepción.
"""
from datetime import datetime, timedelta, timezone
from contextlib import contextmanager
from urllib.parse import urlparse, parse_qs
import re

import pytest
from pydantic import ValidationError
from sqlalchemy import create_engine, select, event
from sqlalchemy.orm import Session

from app.core.db import Base
from app.core.errors import AppError
from app.modules.catalogos import models as _catalogos
from app.modules.compras import models as _compras
from app.modules.financiero import models as _financiero
from app.modules.notificaciones import models as _notificaciones
from app.modules.usuarios.models import Usuario, Administrador, Cliente, RolNombre
from app.modules.vuelos.models import Ciudad, Vuelo, TipoVuelo, EstadoVuelo, Promocion
from app.modules.vuelos import service as vuelos
from app.modules.noticias import service as noticias, promociones_email
from app.modules.noticias.models import Noticia, Mensaje, Respuesta, Suscripcion, EstadoChat, MotivoChat
from app.modules.noticias.schemas import NoticiaCrear, NoticiaEditar, NoticiaGestionOut
from app.modules.mensajeria import service as mensajes


@pytest.fixture
def bd():
    engine = create_engine('sqlite:///:memory:')
    @event.listens_for(engine, 'connect')
    def fk(conn, _):
        conn.execute('PRAGMA foreign_keys=ON')
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add_all([Usuario(id=1, rol=RolNombre.ADMINISTRADOR, nombres='Admin Uno'),
                    Usuario(id=2, rol=RolNombre.ADMINISTRADOR, nombres='Admin Dos'),
                    Usuario(id=3, rol=RolNombre.CLIENTE, nombres='Cliente Uno')])
        db.flush()
        db.add_all([Administrador(id=1, nombre_invitacion='Uno'), Administrador(id=2, nombre_invitacion='Dos'), Cliente(id=3)])
        db.add_all([Ciudad(id=1, codigo='BOG', nombre='Bogotá', pais='Colombia', zona_horaria='America/Bogota'),
                    Ciudad(id=2, codigo='MDE', nombre='Medellín', pais='Colombia', zona_horaria='America/Bogota')])
        db.commit()
        ahora = datetime.now(timezone.utc)
        v = vuelos.crear_vuelo(db, origen=db.get(Ciudad, 1), destino=db.get(Ciudad, 2), tipo=TipoVuelo.NACIONAL,
                              salida_utc=ahora+timedelta(days=3), duracion_min=60, costo=200000,
                              costo_primera=350000, id_administrador=1)
        db.commit()
        yield db, v.id
    engine.dispose()


@pytest.mark.parametrize('datos',[{'tipo':' '},{'titulo':' '},{'contenido':''},{'imagen_url':' '},
                                 {'contenido':'x'*10001},{'vigente_hasta':'2026-12-01T12:00:00'}])
def test_validaciones_noticia(datos):
    with pytest.raises(ValidationError):
        NoticiaCrear(**datos)


def test_noticia_auditoria_y_vigencia(bd):
    db, _ = bd
    n = noticias.crear_noticia_manual(db, titulo='Aviso', contenido='Contenido', id_administrador=1)
    db.commit()
    id_n = n.id
    publicada = n.publicada_en
    datos = noticias.editar_noticia(db,id_n,NoticiaEditar(titulo='  Editada  ',vigente_hasta=publicada+timedelta(days=2)),2)
    salida = NoticiaGestionOut.model_validate(datos)
    assert salida.creado_por==1 and salida.actualizado_por==2 and salida.titulo=='Editada'
    assert salida.estado=='vigente' and salida.vigente_hasta_efectiva==publicada+timedelta(days=2)
    assert noticias.listar_admin(db,1,10,'vigente','  Editada  ')['total']==1
    for d in (publicada-timedelta(seconds=1),publicada+timedelta(days=9)):
        with pytest.raises(AppError) as error:
            noticias.editar_noticia(db,id_n,NoticiaEditar(vigente_hasta=d),2)
        assert error.value.status_code==422
    assert noticias.eliminar_noticia(db,id_n,2)
    assert noticias.eliminar_noticia(db,id_n,1)
    assert db.get(Noticia,id_n).actualizado_por==2
    assert noticias.obtener_noticia(db,id_n) is None
    assert noticias.listar_admin(db,1,10,'eliminada','')['total']==1
    with pytest.raises(AppError):
        noticias.editar_noticia(db,id_n,NoticiaEditar(titulo='No'),1)


def test_noticia_vencida_heredada_y_limite_real(bd):
    db, _ = bd
    n = noticias.crear_noticia_manual(db,titulo='Vencida',vigente_hasta=datetime.now(timezone.utc)-timedelta(days=1),id_administrador=1)
    db.commit()
    assert noticias.gestion_schema(n)['estado']=='vencida'
    assert noticias.listar_admin(db,1,10,'vencida','')['total']==1
    n.publicada_en=datetime.now(timezone.utc)-timedelta(days=9)
    n.vigente_hasta=datetime.now(timezone.utc)+timedelta(days=4)
    db.commit()
    assert noticias.gestion_schema(n)['estado']=='vencida'
    assert noticias.obtener_noticia(db,n.id) is None
    assert noticias.gestion_schema(n)['vigente_hasta_efectiva']==n.publicada_en+timedelta(days=8)


def test_promocion_historial_y_clases(bd):
    db, id_v = bd
    p = vuelos.aplicar_promocion(db,id_v,20,1)
    anterior = p.id
    nueva = vuelos.aplicar_promocion(db,id_v,30,2,promocion_id=anterior)
    hist = vuelos.historial_promociones(db,id_v)
    assert [x['id'] for x in hist]==[nueva.id,anterior]
    assert [x['vigente'] for x in hist]==[True,False]
    assert [x['id_administrador'] for x in hist]==[2,1]
    v=db.get(Vuelo,id_v)
    assert v.costo==200000 and v.costo_efectivo==140000
    assert v.costo_primera==350000 and v.costo_primera_efectivo==245000
    with pytest.raises(AppError) as error:
        vuelos.aplicar_promocion(db,id_v,40,1,promocion_id=anterior)
    assert error.value.status_code==404
    vuelos.eliminar_promocion(db,id_v,anterior)
    assert vuelos.historial_promociones(db,id_v)[0]['activa']
    vuelos.quitar_promocion(db,id_v)
    assert not any(x['activa'] for x in vuelos.historial_promociones(db,id_v))
    assert db.get(Vuelo,id_v).costo_efectivo==200000


@pytest.mark.parametrize('valor',[True,'20',2.5,0,101])
def test_promocion_validacion_servicio(bd,valor):
    db,id_v=bd
    with pytest.raises(AppError) as e:
        vuelos.aplicar_promocion(db,id_v,valor,1)
    assert e.value.status_code==422
    assert vuelos.historial_promociones(db,id_v)==[]


def test_promocion_cancelada_no_vigente(bd):
    db,id_v=bd
    p=vuelos.aplicar_promocion(db,id_v,100,1)
    v=db.get(Vuelo,id_v)
    assert v.costo_efectivo==0
    v.estado=EstadoVuelo.CANCELADO
    db.commit()
    assert db.get(Vuelo,id_v).costo_efectivo==200000
    assert not vuelos.historial_promociones(db,id_v)[0]['vigente']
    with pytest.raises(AppError) as e:
        vuelos.aplicar_promocion(db,id_v,50,1,promocion_id=p.id)
    assert e.value.status_code==409


def test_bandeja_paginacion_resumen_y_estadisticas(bd):
    db,_=bd
    assert mensajes.estadisticas(db)==dict(total=0,abiertos=0,cerrados=0,sin_responder=0,respondidos=0)
    a=mensajes.publicar(db,3,'Consulta 100%','Contenido inicial largo',MotivoChat.CONSULTA)
    b=mensajes.publicar(db,3,'Consulta otra','Contenido inicial largo',MotivoChat.CONSULTA)
    assert mensajes.todos_los_mensajes(db,True,q='  100% ',pagina=1,tamano=1)['total']==1
    assert mensajes.todos_los_mensajes(db,True,pagina=3,tamano=1)['items']==[]
    mensajes.agregar_entrada_admin(db,a.id,1,'Primera respuesta')
    mensajes.agregar_entrada_cliente(db,a.id,3,'Pregunta posterior')
    mensajes.agregar_entrada_admin(db,a.id,2,'Última respuesta')
    salida=mensajes.todos_los_mensajes(db,False,q='100%')[0]
    assert salida.total_entradas==4 and salida.respuesta.contenido=='Primera respuesta'
    assert salida.ultima_entrada.contenido=='Última respuesta'
    assert len(mensajes.conversacion(db,a.id).entradas)==4
    mensajes.cerrar(db,b.id,1)
    legado=Mensaje(id_cliente=3,asunto='Histórico',contenido='Contenido histórico',motivo=MotivoChat.OTRO)
    db.add(legado); db.flush(); db.add(Respuesta(id_mensaje=legado.id,id_administrador=1,contenido='Respuesta antigua'));db.commit()
    assert mensajes.estadisticas(db)==dict(total=3,abiertos=2,cerrados=1,sin_responder=1,respondidos=2)
    p=mensajes.todos_los_mensajes(db,True,estado=EstadoChat.CERRADO,pagina=1,tamano=2)
    assert p['total']==1 and p['items'][0].id==b.id
    with pytest.raises(AppError):
        mensajes.agregar_entrada_admin(db,b.id,1,'No permitido')


def test_correo_promocion_enlace_y_suscripcion(bd,monkeypatch):
    db,id_v=bd
    sus=noticias.suscribir(db,3,'suscriptor@example.com')
    token=sus.token_cancelacion
    p=vuelos.aplicar_promocion(db,id_v,20,1)
    @contextmanager
    def sesion_prueba():
        yield db
    monkeypatch.setattr(promociones_email,'session_scope',sesion_prueba)
    enviados=[]
    monkeypatch.setattr(promociones_email.email_module,'_enviar',lambda correo,asunto,cuerpo: enviados.append((correo,asunto,cuerpo)))
    assert promociones_email.notificar_promocion(p.id)==1
    cuerpo=enviados[0][2]
    assert f'/vuelos/{id_v}' in cuerpo and 'Bogotá' in cuerpo and 'Medellín' in cuerpo
    assert '/cancelar-suscripcion?token='+token in cuerpo
    noticias.cancelar_por_token(db,token)
    assert promociones_email.notificar_promocion(p.id)==0
