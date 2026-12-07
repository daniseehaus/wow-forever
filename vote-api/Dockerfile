FROM python:3.12-slim
WORKDIR /app
COPY server.py .
USER 1000:1000
ENV PYTHONUNBUFFERED=1
CMD ["python", "server.py"]
