FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
WORKDIR /app

COPY src/__init__.py src/__init__.py
COPY src/mlops/ src/mlops/
COPY desarrollo/frontal/index.html desarrollo/frontal/visor.html desarrollo/frontal/metodologia.html /srv/atlas/
COPY desarrollo/frontal/estilos.css desarrollo/frontal/tema.js desarrollo/frontal/visor.js /srv/atlas/
COPY desarrollo/frontal/assets/logo-atlas-de-recarga.png /srv/atlas/assets/
COPY desarrollo/frontal/datos/municipios.json /srv/atlas/datos/

USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=3 \
    CMD ["python", "-c", "from urllib.request import Request, urlopen; urlopen(Request('http://127.0.0.1:8000/datos/municipios.json', method='HEAD'), timeout=3).close()"]
CMD ["python", "-m", "http.server", "8000", "--bind", "0.0.0.0", "--directory", "/srv/atlas"]
