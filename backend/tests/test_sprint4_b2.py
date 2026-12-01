import pytest
from tests.test_sprint3_promociones_mensajes import adm, cab, v, token_admin


def test_noticia_crud(client, adm):
    r=client.post("/admin/noticias",headers=adm,json={"titulo":"Sprint cuatro","contenido":"Contenido de prueba"})
    assert r.status_code==201,r.text
    n=r.json(); assert n["creado_por"] is not None
    url=f"/admin/noticias/{n['id']}"
    r=client.put(url,headers=adm,json={"titulo":"Editada"}); assert r.status_code==200,r.text
    assert r.json()["actualizado_por"]==n["creado_por"]
    assert client.get("/admin/noticias?q=Editada",headers=adm).json()["total"]==1
    assert client.delete(url,headers=adm).status_code==204
    assert client.get(f"/noticias/{n['id']}").status_code==404
    assert client.get("/admin/noticias?estado=eliminada",headers=adm).json()["total"]>=1


def test_promocion_historial(client,adm,v):
    url=f"/admin/vuelos/{v.id}/promocion"
    r=client.post(url,headers=adm,json={"porcentaje":20}); assert r.status_code==201,r.text
    anterior=r.json()["id"]
    r=client.put(f"{url}/{anterior}",headers=adm,json={"porcentaje":30}); assert r.status_code==200,r.text
    nueva=r.json()["id"]; assert nueva!=anterior
    filas=client.get(url+"es",headers=adm).json(); assert len(filas)==2
    assert sum(x["activa"] for x in filas)==1
    assert client.delete(f"{url}/{nueva}",headers=adm).status_code==204
    assert not any(x["activa"] for x in client.get(url+"es",headers=adm).json())

@pytest.mark.parametrize("valor",[True,"20",2.5,0,101])
def test_descuento_invalido(client,adm,v,valor):
    assert client.post(f"/admin/vuelos/{v.id}/promocion",headers=adm,json={"porcentaje":valor}).status_code==422


def test_bandeja(client,adm,cab):
    r=client.post("/mensajes",headers=cab,json={"motivo":"consulta","asunto":"Consulta única","contenido":"Contenido de prueba suficiente"}); assert r.status_code==201,r.text
    id=r.json()["id"]
    url="/admin/mensajes"
    r=client.get(url+"?q=única&pagina=1&tamano=1&sin_responder=true",headers=adm); assert r.status_code==200,r.text
    assert r.json()["total"]==1
    antes=client.get(url+"/estadisticas",headers=adm).json()
    assert client.post(f"{url}/{id}/entradas",headers=adm,json={"contenido":"Respuesta de prueba"}).status_code==201
    despues=client.get(url+"/estadisticas",headers=adm).json()
    assert despues["respondidos"]==antes["respondidos"]+1
    assert client.get(url+"?sin_responder=true&q=única&pagina=1",headers=adm).json()["total"]==0

@pytest.mark.parametrize("url",["/admin/noticias","/admin/mensajes/estadisticas"])
def test_permisos(client,cab,url):
    assert client.get(url,headers=cab).status_code==403


def test_correo_solo_creacion(client,adm,cab,v,correos):
    correo="sprint4@correo.com"
    assert client.put("/noticias/suscripcion",headers=cab,json={"correo":correo}).status_code==200
    inicio=len(correos)
    r=client.post("/admin/noticias",headers=adm,json={"titulo":"Aviso cuatro"}); assert r.status_code==201,r.text
    url=f"/admin/noticias/{r.json()['id']}"
    assert client.put(url,headers=adm,json={"titulo":"Editado"}).status_code==200
    assert client.delete(url,headers=adm).status_code==204
    url=f"/admin/vuelos/{v.id}/promocion"
    r=client.post(url,headers=adm,json={"porcentaje":20}); assert r.status_code==201,r.text
    r=client.put(f"{url}/{r.json()['id']}",headers=adm,json={"porcentaje":30}); assert r.status_code==200,r.text
    assert client.delete(f"{url}/{r.json()['id']}",headers=adm).status_code==204
    enviados=[c for c in correos[inicio:] if c["destinatario"]==correo]
    assert len(enviados)==2
    assert all("/cancelar-suscripcion?token=" in c["cuerpo"] for c in enviados)


def test_edicion_no_cambia_tiquete(client,adm,cab,v):
    from tests.test_compras import _cuerpo,_item,_viajero
    from tests.conftest import recargar
    recargar(client,cab,1000000)
    url=f"/admin/vuelos/{v.id}/promocion"
    r=client.post(url,headers=adm,json={"porcentaje":20}); assert r.status_code==201,r.text
    promo=r.json()["id"]
    r=client.post("/compras",headers=cab,json=_cuerpo(_item(v,[_viajero(1)]))); assert r.status_code==201,r.text
    ticket=r.json()["tiquetes"][0]
    assert ticket["precio"]==160000
    assert client.put(f"{url}/{promo}",headers=adm,json={"porcentaje":30}).status_code==200
    assert client.get(f"/tiquetes/{ticket['id']}",headers=cab).json()["precio"]==160000


@pytest.mark.parametrize('datos',[{'tipo':' '},{'titulo':' '},{'contenido':' '},{'contenido':'x'*10001},
                                 {'vigente_hasta':'2026-12-01T12:00:00'}])
def test_noticia_campos_invalidos(client,adm,datos):
    r=client.post('/admin/noticias',headers=adm,json=datos)
    assert r.status_code==422 and r.json()['error']['code']=='validacion'


def test_noticia_editar_vigencia(client,adm):
    from datetime import datetime,timedelta
    n=client.post('/admin/noticias',headers=adm,json={'titulo':'Vigencia'}).json()
    publicada=datetime.fromisoformat(n['publicada_en'].replace('Z','+00:00'))
    url=f"/admin/noticias/{n['id']}"
    for dias in (-1,9):
        r=client.put(url,headers=adm,json={'vigente_hasta':(publicada+timedelta(days=dias)).isoformat()})
        assert r.status_code==422 and 'vigente_hasta' in r.json()['error']['fields']
    r=client.put(url,headers=adm,json={'vigente_hasta':(publicada+timedelta(days=2)).isoformat()})
    assert r.status_code==200,r.text
    assert r.json()['estado']=='vigente'
    assert client.put(url,headers=adm,json={'id_vuelo':999999}).status_code==404


def test_promocion_id_ajeno_e_inactivo(client,adm,v,db_session):
    from tests.test_compras import _vuelo
    otro=_vuelo(db_session,costo=300000)
    a=f'/admin/vuelos/{v.id}/promocion'; b=f'/admin/vuelos/{otro.id}/promocion'
    r=client.post(a,headers=adm,json={'porcentaje':20}); assert r.status_code==201,r.text
    anterior=r.json()['id']
    assert client.put(f'{b}/{anterior}',headers=adm,json={'porcentaje':30}).status_code==404
    assert client.delete(f'{b}/{anterior}',headers=adm).status_code==404
    assert client.put(f'{a}/{anterior}',headers=adm,json={'porcentaje':30}).status_code==200
    assert client.put(f'{a}/{anterior}',headers=adm,json={'porcentaje':40}).status_code==404
    assert client.delete(a,headers=adm).status_code==204
    assert client.delete(a,headers=adm).status_code==404


def test_bandeja_filtros_paginacion_y_cierre(client,adm,cab):
    url='/admin/mensajes'
    ids=[]
    for i in range(3):
        r=client.post('/mensajes',headers=cab,json={'motivo':'consulta','asunto':f'Consulta 100% {i}','contenido':'Contenido de prueba suficiente'})
        assert r.status_code==201,r.text
        ids.append(r.json()['id'])
    assert isinstance(client.get(url,headers=adm).json(),list)
    p={'q':' 100% ','motivo':'consulta','pagina':1,'tamano':2}
    r=client.get(url,headers=adm,params=p); assert r.status_code==200,r.text
    assert r.json()['total']==3 and len(r.json()['items'])==2
    assert len(client.get(url,headers=adm,params=dict(p,pagina=2)).json()['items'])==1
    assert client.get(url,headers=adm,params=dict(p,pagina=3)).json()['items']==[]
    assert client.get(url,headers=adm,params={'pagina':0}).status_code==422
    assert client.get(url,headers=adm,params={'tamano':101}).status_code==422
    assert client.post(f'{url}/{ids[0]}/entradas',headers=adm,json={'contenido':'Respuesta'}).status_code==201
    assert client.get(url,headers=adm,params=p).json()['total']==2
    assert client.get(url,headers=adm,params=dict(p,sin_responder=False)).json()['total']==3
    assert client.post(f'{url}/{ids[0]}/cerrar',headers=adm).status_code==200
    assert client.post(f'{url}/{ids[0]}/entradas',headers=adm,json={'contenido':'No permitido'}).status_code==409
    stats=client.get(url+'/estadisticas',headers=adm).json()
    assert stats['total']==stats['abiertos']+stats['cerrados']==stats['sin_responder']+stats['respondidos']


def test_b2_root_no_accede(client):
    from app.core.config import get_settings
    from tests.conftest import auth_headers,login
    s=get_settings(); root=auth_headers(login(client,s.ROOT_ID,s.ROOT_PASSWORD))
    for url in ('/admin/noticias','/admin/mensajes','/admin/mensajes/estadisticas','/admin/vuelos/1/promociones'):
        assert client.get(url,headers=root).status_code==403
