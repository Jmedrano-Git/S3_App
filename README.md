# Lab S3 - App de Gestión de Imágenes

App web que sube, lista y elimina imágenes de un bucket S3 privado usando presigned URLs.
El navegador nunca recibe credenciales AWS.

## Requisitos
- Node.js 18+
- Bucket S3 ya creado y configurado (Ejercicios 1-3 del laboratorio)
- Usuario IAM `app-imagenes-user` con su política mínima (Ejercicio 2)
- CORS configurado en el bucket (ver más abajo)

## Setup

```powershell
cd backend
npm install
copy .env.example .env
# Edita .env con tu bucket, region, Access Key y Secret Key
npm start
```

Abre http://localhost:3000 en el navegador.

## CORS en el bucket S3

En la consola: S3 → bucket → Permissions → CORS → pega:

```json
[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["PUT", "GET"],
    "AllowedOrigins": ["http://localhost:3000"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

## Estructura

```
backend/
  server.js       <- API Express con 3 endpoints
  package.json
  .env            <- credenciales (NO subir a Git)
  .gitignore
frontend/
  index.html
  app.js
  styles.css
```

## Endpoints

- `POST /api/upload-url` → genera URL prefirmada para subir (5 min)
- `GET /api/images` → lista con URLs de visualización (15 min)
- `DELETE /api/images/:key` → elimina un objeto

## Seguridad implementada
- Validación en frontend Y backend (tipo MIME, tamaño)
- Sanitización de nombre de archivo
- Cifrado SSE-S3 forzado en cada upload
- Keys únicos por subida (no se sobrescriben archivos)
- Bucket privado: solo accesible vía presigned URL
