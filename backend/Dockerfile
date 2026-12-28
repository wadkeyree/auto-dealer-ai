FROM python:3.12-slim
WORKDIR /srv/backend
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 ENVIRONMENT=production
COPY constraints.txt requirements.txt ./
RUN python -m pip install --no-cache-dir -c constraints.txt -r requirements.txt && python -m pip check
COPY app app
COPY alembic.ini ./
COPY migrations migrations
USER 10001:10001
EXPOSE 8000
CMD ["python","-m","uvicorn","app.serve:app","--host","0.0.0.0","--port","8000","--no-access-log"]
