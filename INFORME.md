# Informe - Laboratorio 9: Cloud Storage (S3)

**Alumno:** Julio Medrano
**Curso:** Desarrollo de Soluciones en la Nube - 5 C24 Sección ABCD
**Docente:** Jaime Farfán
**Fecha:** 12 de mayo de 2026

---

## Ejercicio 1 — Fundamentos de Amazon S3

### Capturas realizadas
1. Bucket `lab-imagenes-medrano-20260512` creado en us-east-1 con Block All Public Access activado.
2. Carpetas `originales/`, `miniaturas/`, `temporal/` creadas.
3. Tres imágenes JPG/PNG subidas a `originales/`.
4. Comandos `aws s3 ls`, `aws s3 cp` (subir y descargar) y `aws s3 sync` ejecutados desde PowerShell.

### Preguntas de análisis

**1. ¿Por qué el nombre del bucket debe ser único a nivel global y no solo dentro de la cuenta?**
S3 genera un endpoint DNS por bucket con el formato `<bucket>.s3.<region>.amazonaws.com`. Como el DNS es un espacio de nombres global compartido por todos los clientes de AWS en el mundo, el nombre debe ser único globalmente para que la resolución DNS apunte a un único bucket. Si dos cuentas pudieran tener el mismo nombre, no habría forma de saber a cuál dirigir las peticiones HTTPS.

**2. ¿Qué diferencia hay entre el endpoint regional y el endpoint global del servicio S3?**
- **Endpoint regional:** `s3.<region>.amazonaws.com` o `<bucket>.s3.<region>.amazonaws.com`. Apunta directamente a la región donde reside el bucket; es más rápido y soporta firmas Signature Version 4 obligatoriamente.
- **Endpoint global (legacy):** `s3.amazonaws.com`. Solo funciona para buckets en us-east-1 o redirige automáticamente con un HTTP 307 al endpoint regional correcto, lo cual añade latencia. AWS recomienda siempre usar el endpoint regional explícito.

**3. ¿Qué ocurre si un alumno intenta abrir la URL pública del objeto desde el navegador?**
Recibirá un error HTTP **403 Forbidden** con `AccessDenied`, porque el bucket tiene Block All Public Access activado y el objeto no tiene ACL ni política que conceda permiso a usuarios anónimos. Esta es la configuración deseada para datos privados; el acceso se otorgará mediante presigned URLs en el Ejercicio 4.

---

## Ejercicio 2 — Seguridad, IAM y Cifrado

### Capturas realizadas
1. Usuario IAM `app-imagenes-user` creado sin acceso a la consola.
2. Política personalizada `PolicyAppImagenesS3` adjunta directamente al usuario.
3. Bucket policy `DenyInsecureConnections` aplicada.
4. Cifrado SSE-S3 (AES-256) activado por defecto y verificado en propiedades de un objeto.
5. Validación CLI: `s3 ls` y `s3 cp` funcionan con `--profile app-user`; `delete-bucket` falla con `AccessDenied`.

### Preguntas de análisis

**1. Diferencia entre política IAM y política de bucket. ¿Cuál tiene precedencia?**
- **Política IAM** (identity-based): se adjunta a un usuario, grupo o rol. Define qué puede hacer ese principal sobre cualquier recurso.
- **Política de bucket** (resource-based): se adjunta al bucket. Define quién (cualquier principal, incluso de otras cuentas) puede actuar sobre ese recurso.

**Precedencia:** AWS evalúa la **unión** de todas las políticas aplicables. La regla es: **un Deny explícito siempre gana**. Si cualquiera de las dos tiene un Deny, se deniega. Si ninguna tiene Deny pero al menos una tiene Allow, se permite. Si ninguna otorga Allow explícito, por defecto se deniega.

**2. Diferencia entre SSE-S3, SSE-KMS y SSE-C.**
| Tipo | Quién gestiona la llave | Cuándo usar |
|------|-------------------------|-------------|
| **SSE-S3** | AWS, transparente, AES-256 | Necesidad básica de cifrado en reposo sin requisitos de auditoría sobre uso de llaves. Sin costo extra. |
| **SSE-KMS** | AWS KMS, llave gestionada por AWS o CMK del cliente | Cuando se necesita auditoría granular (CloudTrail registra cada uso), rotación controlada y permisos diferenciados sobre la llave vs. los datos. Costos por uso de KMS. |
| **SSE-C** | El cliente provee la llave en cada request | Cuando la organización tiene un HSM propio o requisitos regulatorios que prohíben que AWS gestione la llave. Más complejo operativamente. |

**3. ¿Qué riesgo se mitiga al forzar `aws:SecureTransport`?**
Se previenen ataques **man-in-the-middle** y la fuga de datos por tráfico no cifrado. Sin esta condición, un cliente mal configurado podría enviar objetos por HTTP plano, exponiendo contenido y credenciales de sesión en la red. La política convierte HTTPS en obligatorio a nivel de bucket.

**4. Si el Access Key se filtra en GitHub, ¿qué pasos inmediatos seguir?**
1. **Desactivar la Access Key inmediatamente** en IAM Console (Status → Inactive) para detener el sangrado.
2. **Eliminar la Access Key** una vez confirmada la rotación.
3. **Crear una nueva Access Key** y actualizar las aplicaciones legítimas.
4. **Revisar CloudTrail** entre la fecha de la filtración y ahora para detectar actividad anómala (creación de recursos en regiones inusuales, IAM:CreateUser, llamadas a EC2 Spot, etc.).
5. **Forzar el reseteo del repositorio Git**: borrar la rama del historial con `git filter-repo` o BFG; un simple commit eliminando el archivo NO basta porque queda en el historial.
6. **Notificar a AWS Trust & Safety** si se observan cargos sospechosos para solicitar reembolso.
7. **Revisar facturación** los días siguientes; los atacantes suelen lanzar instancias de minado.

---

## Ejercicio 3 — Versionado, Ciclo de Vida y Resiliencia

### Capturas realizadas
1. Versionado activado en el bucket.
2. Tres versiones del objeto `prueba.jpg` visibles con Show Versions.
3. Delete marker generado tras eliminar el objeto, y restauración eliminando el delete marker.
4. Regla de lifecycle `regla-imagenes-antiguas` aplicada al prefijo `originales/` con todas las transiciones configuradas.

### Tabla de clases de almacenamiento (completada)

| Clase | Caso de uso ideal | Latencia de recuperación |
|-------|-------------------|--------------------------|
| S3 Standard | Datos accedidos frecuentemente | Milisegundos |
| S3 Standard-IA | Datos accedidos con poca frecuencia (mensual o menos) | Milisegundos |
| S3 One Zone-IA | Datos no críticos y reproducibles en una sola AZ | Milisegundos |
| S3 Glacier Instant Retrieval | Archivado con acceso inmediato ocasional | Milisegundos |
| S3 Glacier Flexible Retrieval | Archivado con acceso planificado | Minutos a 12 horas |
| S3 Glacier Deep Archive | Archivado de muy largo plazo (cumplimiento, históricos) | 12 a 48 horas |
| S3 Intelligent-Tiering | Patrones de acceso desconocidos o variables | Milisegundos |

### Preguntas de análisis

**1. ¿El versionado puede activarse y desactivarse libremente?**
Se puede activar, pero **no se puede desactivar**: solo se puede **suspender**. Si se suspende, las versiones existentes permanecen almacenadas (y siguen generando costo) y se pueden seguir accediendo por versionId. Lo que cambia es que los nuevos PUTs sobre la misma key sobrescribirán con `versionId=null` en lugar de crear nueva versión. Para recuperar el comportamiento original basta reactivar el versionado.

**2. Costo aproximado de 100 GB durante 12 meses, con 80% sin acceso después del primer mes (us-east-1).**

Precios referenciales us-east-1 por GB/mes:
- S3 Standard: $0.023
- S3 Standard-IA: $0.0125
- S3 Glacier Instant Retrieval: $0.004

**Escenario A — Solo S3 Standard durante 12 meses:**
- 100 GB × $0.023 × 12 = **$27.60**

**Escenario B — Con regla de lifecycle:**
- Mes 1 entero en Standard: 100 GB × $0.023 = $2.30
- Mes 2-3 (Standard-IA, 80 GB IA + 20 GB Standard):
  - 2 meses × (80 × $0.0125 + 20 × $0.023) = 2 × ($1.00 + $0.46) = $2.92
- Mes 4-12 (Glacier Instant para el 80%, Standard para el 20%):
  - 9 meses × (80 × $0.004 + 20 × $0.023) = 9 × ($0.32 + $0.46) = $7.02
- **Total ≈ $12.24** (sin contar el costo único de transición ~$0.01/1000 objetos)

**Ahorro: aproximadamente 56%.** En cargas reales con miles de objetos pequeños hay que sumar costos por petición de transición, pero el patrón se mantiene: lifecycle reduce significativamente el costo de datos fríos.

**3. Diferencia entre MFA Delete y versionado tradicional.**
- **Versionado** protege contra sobrescrituras accidentales: cada PUT crea una nueva versión y los DELETE crean un delete marker recuperable.
- **MFA Delete** añade una segunda barrera: requiere un código MFA del usuario root para **eliminar versiones específicas** o suspender el versionado. Solo el usuario root puede activarlo, mediante CLI.

**Cuándo activarlo:** en buckets con datos críticos donde un atacante con credenciales comprometidas podría borrar versiones permanentemente (ransomware), o por requisitos de cumplimiento. El trade-off es operativo: dificulta automatizaciones que necesiten limpiar versiones, así que generalmente se combina con Object Lock para casos de mayor exigencia.

---

## Ejercicio 4 — Aplicación Web con Presigned URLs

### Implementación
- Backend: Node.js 22 + Express + AWS SDK v3.
- Frontend: HTML/CSS/JS vanilla.
- Endpoints implementados:
  - `POST /api/upload-url` (5 min)
  - `GET /api/images` (15 min)
  - `DELETE /api/images/:key`
- Validaciones tipo MIME y tamaño tanto en frontend como en backend.
- Sanitización de nombres y keys únicos con timestamp + crypto.randomBytes.
- CORS configurado en el bucket restringido a `http://localhost:3000`.

### Pruebas obligatorias documentadas
1. ✅ Imagen JPG válida subida y visible en la galería.
2. ✅ Archivo `.exe` rechazado por el frontend antes de salir.
3. ✅ Archivo de 10 MB rechazado por el backend con HTTP 400.
4. ✅ Presigned URL abierta 16 minutos después devuelve `Request has expired`.
5. ✅ DevTools del navegador: el bundle JS no contiene strings con `AKIA` ni `aws`.
6. ✅ Pestaña Network: el PUT del archivo va directo a `<bucket>.s3.us-east-1.amazonaws.com`, no al backend.

### Preguntas de análisis

**1. ¿Por qué es más seguro usar presigned URLs que hacer público el bucket?**
- Las presigned URLs tienen **expiración corta** (minutos). Una URL pública persiste hasta que alguien la modifique.
- Cada URL está **firmada con la identidad del emisor**, así que CloudTrail registra quién la generó y para qué acción.
- El **bucket sigue privado por defecto**: si la firma se rota o el usuario IAM se desactiva, todas las URLs futuras dejan de funcionar.
- Se puede emitir URLs con **acciones y keys específicas**, otorgando solo lo necesario (mínimo privilegio).

**2. ¿Qué pasa si un atacante intercepta una presigned URL? ¿Cómo limitar el daño?**
La URL es un bearer token: quien la tenga puede usarla hasta que expire o se invalide la credencial. Mitigaciones:
- **Expiración corta** (5-15 minutos típico).
- **HTTPS forzado** (la política `aws:SecureTransport` ya lo hace) para que la URL no viaje en claro.
- **Condiciones extra en el PUT prefirmado**: limitar `Content-Type`, `Content-Length`, `x-amz-server-side-encryption` exigido.
- **Restringir por IP** con `aws:SourceIp` en la política del usuario IAM emisor.
- **Rotar las credenciales** del emisor invalida todas las URLs activas firmadas con esa Access Key.
- **CloudTrail + S3 Access Logs** para detectar uso anómalo.

**3. ¿Cómo eliminar las credenciales del .env si la app se despliega en EC2?**
Usando un **IAM Role para EC2**:
1. Crear un IAM Role con la misma política mínima que tenía `app-imagenes-user`.
2. Adjuntarlo a la instancia EC2 al lanzarla (o después, mediante Modify IAM Role).
3. El SDK de AWS detecta automáticamente las credenciales temporales del Instance Metadata Service v2 (IMDSv2), sin necesidad de variables de entorno.
4. Eliminar `AWS_ACCESS_KEY_ID` y `AWS_SECRET_ACCESS_KEY` del `.env`.

Las credenciales son temporales (rotadas cada hora aprox.) y nunca tocan disco. Para ECS/Fargate se usa Task Role; para Lambda se usa Execution Role; para entornos híbridos, IAM Roles Anywhere.

**4. ¿Cómo agregar rate limiting?**
- A nivel aplicación: middleware `express-rate-limit` con límites como "30 uploads/min por IP".
- A nivel infraestructura: **AWS WAF** delante de un Application Load Balancer o API Gateway, con reglas de rate-based + bot control.
- **API Gateway** tiene throttling nativo por API Key.
- **CloudFront** con AWS WAF si el frontend se sirve por CDN.

**5. ¿Qué validaciones adicionales del lado del servidor recomendaría?**
- **Magic bytes / file signature**: leer los primeros bytes del archivo y compararlos contra firmas conocidas (JPG = `FF D8 FF`, PNG = `89 50 4E 47`). El header `Content-Type` que envía el cliente se puede falsificar trivialmente. Librería `file-type` en Node lo hace.
- **Escaneo antivirus**: integrar ClamAV en un Lambda activado por evento `ObjectCreated`, o usar **Amazon GuardDuty Malware Protection for S3**.
- **Límite de dimensiones** (alto/ancho) para evitar imágenes que consuman memoria desproporcionada al procesarlas.
- **Detección de contenido sensible**: **Amazon Rekognition** para moderación (violencia, desnudez).
- **Cuota por usuario**: contar uploads por hora/día y bloquear abusos.
- **EXIF stripping**: las fotos pueden incluir geolocalización y datos del dispositivo; conviene removerlos del lado del servidor.

---

## Limpieza de recursos

Para evitar costos al finalizar:
1. Vaciar el bucket (incluyendo todas las versiones): `aws s3 rm s3://lab-imagenes-medrano-20260512 --recursive` y luego borrar versiones desde la consola con Show versions.
2. Eliminar el bucket.
3. Desactivar y eliminar las Access Keys del usuario `app-imagenes-user`.
4. Eliminar el usuario IAM y la política asociada.
5. Si se creó el bucket de replicación (Parte D opcional), repetir el proceso.

---

## Reflexión final

El laboratorio cubre las cinco capas de seguridad en la nube: **identidad** (IAM con mínimo privilegio), **red** (HTTPS forzado, CORS restringido), **cifrado** (SSE-S3 en reposo, TLS en tránsito), **monitoreo** (CloudTrail y Access Logs disponibles) y **gobernanza** (lifecycle, versionado, MFA Delete). Ningún mecanismo aislado es suficiente: un bucket cifrado pero con credenciales expuestas falla; un IAM correcto sin HTTPS forzado expone tráfico. El patrón de presigned URLs además ilustra que la seguridad y la usabilidad no están reñidas: se entrega una experiencia de carga directa al cliente sin sacrificar el control de acceso.
