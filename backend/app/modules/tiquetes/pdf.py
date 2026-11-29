"""
Pasabordo en PDF (HU34/HU35). Se arma con `reportlab` a partir de los datos del tiquete: no depende de
archivos guardados, asi la descarga y el adjunto del correo siempre salen iguales y vigentes.
"""
from io import BytesIO
from zoneinfo import ZoneInfo

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode import qr
from reportlab.graphics.shapes import Drawing
from reportlab.lib.colors import HexColor, white
from reportlab.pdfgen import canvas

from app.modules.compras.models import Pasabordo

_BOGOTA = ZoneInfo("America/Bogota")
_AZUL = HexColor("#0d1b4c")
_GRIS = HexColor("#667085")
_CLARO = HexColor("#eef2ff")

ANCHO, ALTO = 600, 270  # puntos (aprox. 21 x 9.5 cm)


def _fecha(dt, zona: ZoneInfo) -> str:
    return dt.astimezone(zona).strftime("%d/%m/%Y %H:%M")


def generar_pasabordo(pasabordo: Pasabordo) -> bytes:
    """Devuelve el PDF del pasabordo. Si esta anulado se marca con una franja roja."""
    t = _tiquete_de(pasabordo)
    vuelo, viajero = t.vuelo, t.viajero
    zona_origen = ZoneInfo(vuelo.origen.zona_horaria)
    zona_destino = ZoneInfo(vuelo.destino.zona_horaria)

    buffer = BytesIO()
    c = canvas.Canvas(buffer, pagesize=(ANCHO, ALTO))
    c.setTitle(f"Pasabordo {pasabordo.codigo}")
    c.setAuthor("AeroTiquetes")

    # Franja superior
    c.setFillColor(_AZUL)
    c.rect(0, ALTO - 46, ANCHO, 46, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont("Helvetica-Bold", 18)
    c.drawString(24, ALTO - 30, "AeroTiquetes")
    c.setFont("Helvetica", 11)
    c.drawRightString(ANCHO - 24, ALTO - 28, f"Pasabordo {pasabordo.codigo}")

    # Ruta
    c.setFillColor(_AZUL)
    c.setFont("Helvetica-Bold", 34)
    c.drawString(24, ALTO - 96, vuelo.origen.codigo)
    c.drawString(190, ALTO - 96, vuelo.destino.codigo)
    c.setStrokeColor(_AZUL)
    c.setLineWidth(2)
    c.line(106, ALTO - 84, 168, ALTO - 84)  # flecha dibujada: Helvetica no tiene el simbolo
    c.line(160, ALTO - 78, 168, ALTO - 84)
    c.line(160, ALTO - 90, 168, ALTO - 84)
    c.setFillColor(_GRIS)
    c.setFont("Helvetica", 10)
    c.drawString(24, ALTO - 112, vuelo.origen.nombre)
    c.drawString(190, ALTO - 112, vuelo.destino.nombre)

    # Datos
    def dato(x: float, y: float, etiqueta: str, valor: str, grande: bool = False) -> None:
        c.setFillColor(_GRIS)
        c.setFont("Helvetica", 8)
        c.drawString(x, y, etiqueta.upper())
        c.setFillColor(_AZUL)
        c.setFont("Helvetica-Bold", 15 if grande else 11)
        c.drawString(x, y - (17 if grande else 14), valor)

    nombre = f"{viajero.nombres} {viajero.apellidos}".upper()
    dato(24, ALTO - 140, "Pasajero", nombre)
    dato(24, ALTO - 182, "Documento", t.documento)
    dato(190, ALTO - 182, "Vuelo", vuelo.codigo)
    dato(24, ALTO - 224, "Salida", f"{_fecha(vuelo.salida_utc, zona_origen)} ({vuelo.origen.codigo})")
    dato(190, ALTO - 224, "Llegada", f"{_fecha(vuelo.llegada_utc, zona_destino)} ({vuelo.destino.codigo})")

    # Silla / clase en una caja destacada
    c.setFillColor(_CLARO)
    c.roundRect(370, ALTO - 150, 100, 92, 8, stroke=0, fill=1)
    c.setFillColor(_GRIS)
    c.setFont("Helvetica", 8)
    c.drawCentredString(420, ALTO - 72, "SILLA")
    c.setFillColor(_AZUL)
    c.setFont("Helvetica-Bold", 38)
    c.drawCentredString(420, ALTO - 112, t.numero_silla or "—")
    c.setFont("Helvetica", 10)
    c.drawCentredString(420, ALTO - 136, t.clase.value.capitalize())

    dato(370, ALTO - 182, "Codigo de reserva", t.codigo_reserva, grande=True)

    # QR (codigo del pasabordo + reserva)
    codigo_qr = qr.QrCodeWidget(f"{pasabordo.codigo}|{t.codigo_reserva}|{vuelo.codigo}")
    x0, y0, x1, y1 = codigo_qr.getBounds()
    lado = 92
    dibujo = Drawing(lado, lado, transform=[lado / (x1 - x0), 0, 0, lado / (y1 - y0), 0, 0])
    dibujo.add(codigo_qr)
    renderPDF.draw(dibujo, c, ANCHO - lado - 24, ALTO - 150)

    # Pie
    c.setFillColor(_GRIS)
    c.setFont("Helvetica", 8)
    c.drawString(24, 14, "Presentate con tu documento. Horas en la zona horaria de cada ciudad. La silla ya no se puede cambiar.")

    if pasabordo.anulado_en is not None:
        c.saveState()
        c.setFillColor(HexColor("#b42318"))
        c.translate(ANCHO / 2, ALTO / 2 - 20)
        c.rotate(18)
        c.setFont("Helvetica-Bold", 60)
        c.drawCentredString(0, 0, "ANULADO")
        c.restoreState()

    c.showPage()
    c.save()
    return buffer.getvalue()


def _tiquete_de(pasabordo: Pasabordo):
    """El tiquete del pasabordo (consulta diferida para no crear ciclos de importacion)."""
    from sqlalchemy.orm import object_session

    from app.modules.compras.models import Tiquete

    return object_session(pasabordo).get(Tiquete, pasabordo.id_tiquete)
