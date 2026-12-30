# Pockly

Pockly es una colección de herramientas web gratuitas en inglés y español. Flow reúne un tablero personal, hábitos, un bloc de notas con autoguardado y un constructor de automatizaciones. Las herramientas públicas funcionan sin cuenta. Una cuenta de Flow permite sincronizar flujos y abrir un espacio de tareas y hábitos compartido entre dispositivos.

[Visitar Pockly](https://www.pockly.uk/)

## Aplicaciones y dominios

| Directorio | Dominio | Funciones |
| --- | --- | --- |
| `landing/` | `www.pockly.uk` | Catálogo, navegación y páginas informativas |
| `productivity/` | `flow.pockly.uk` | Tablero, hábitos, bloc de notas, automatizaciones y cuenta |
| `text/` | `text.pockly.uk` | Conteo de palabras, cambios de mayúsculas, comparación de texto y contraseñas |
| `image/` | `image.pockly.uk` | Conversión y redimensionamiento, compresión, recorte, Base64 y eliminación de fondo |
| `json/` | `json.pockly.uk` | Generación, plantillas, validación, transformación y conversión de formatos |
| `url/` | `url.pockly.uk` | Limpieza y codificación de URL, UTM y códigos QR |
| `calculator/` | `calculator.pockly.uk` | Porcentajes, divisas y conversiones de unidades |

Las siete aplicaciones Angular se compilan de forma independiente en un workspace de pnpm. `packages/shared/` contiene componentes de interfaz, traducción, SEO y transformaciones TypeScript reutilizables. Compartir código permite reutilizar operaciones y mantener despliegues y tiempos de carga independientes.

La primera puesta en línea de la cuenta puede verificarse en el dominio temporal de Amplify, mientras los subdominios actuales siguen en Vercel. Una consolidación posterior bajo rutas como `pockly.uk/text` permitiría compartir sesión y almacenamiento por origen. Requeriría redirecciones para las URLs publicadas, cambios de SEO y una estrategia explícita para conservar datos locales que hoy pertenecen a otro origen. Por ahora, Flow aloja las funciones que sí comparten sesión y datos.

## Instalación y desarrollo local

Requisitos de frontend: Node.js 24 y pnpm 10.28.0. Ejecuta los comandos de desarrollo dentro de la aplicación correspondiente.

```sh
# Desde la raíz del repositorio
(cd productivity && pnpm install --frozen-lockfile)
(cd packages/shared && pnpm build)
(cd productivity && pnpm start)
```

Abre [Flow local](http://localhost:4200). En `/automations` puedes guardar un flujo y ejecutar una transformación con datos de prueba. El sitio local funciona sin configuración de AWS. Las versiones en español usan el prefijo `/es`.

En `image/`, descarga los archivos públicos del removedor de fondo existente con `pnpm run fetch:bg-assets` si quieres usar esa herramienta en desarrollo. La compilación ordinaria con `pnpm build` prepara también esos archivos. Flow ofrece eliminación de **fondos de color uniforme** mediante una transformación local.

## Arquitectura

```mermaid
flowchart LR
    Web["Angular · Flow"] --> Builder["Constructor y biblioteca"]
    Builder --> Registry["Registro TypeScript y motor por lotes"]
    Registry --> Worker["Web Worker y procesamiento local"]
    Worker --> Download["Descargas individuales y ZIP"]
    Web --> Guest["Tablero, hábitos y bloc de notas"]
    Guest --> Storage["Almacenamiento del navegador"]
    Builder --> Storage
    Web --> SDK["SDK oficial de Amplify Gen 3"]
    SDK --> Auth["Autenticación administrada"]
    SDK --> API["Data API"]
    Auth --> API
    API --> PG["PostgreSQL · RLS por propietario"]
```

El motor valida cada flujo contra los identificadores de herramientas, sus tipos de entrada y salida y los parámetros registrados. Procesa los pasos secuencialmente por archivo y limita el trabajo en paralelo entre archivos. La configuración inicial es de 20 archivos, 10 MiB por archivo, 50 MiB por lote y dos archivos simultáneos. La interfaz muestra el progreso, permite cancelar y ofrece reintentar los elementos fallidos. Hay plantillas de imágenes, desarrollo, texto, transformación de datos y productividad. El contrato `WorkflowProposalSource` permite validar una futura propuesta JSON con el mismo registro. La ejecución se inicia con una acción del usuario.

Los archivos, el texto de entrada, las imágenes, las contraseñas generadas, los resultados y el contenido del bloc de notas se procesan o guardan en el dispositivo. Las cuentas sincronizan definiciones de flujo, preferencias, favoritos y metadatos de ejecución sin contenido. Las tareas y los hábitos conservan su espacio local. El espacio sincronizado se abre explícitamente y ofrece una acción separada para copiar datos del dispositivo. Los recordatorios del tablero y los hábitos se muestran dentro de Flow y sus preferencias quedan en el dispositivo.

Amplify Gen 3 es el único backend de la aplicación. El SDK oficial `@aws-amplifygen3/backend-client-js` incluye un cliente del protocolo PostgREST como dependencia transitiva. Todo el tráfico de cuenta y datos apunta al backend de Amplify configurado para el entorno.

### Modelo de datos

Las migraciones se aplican en orden desde `migrations/`. PostgreSQL conserva los pasos y las listas de verificación como filas independientes. Una plantilla guardada usa las mismas entidades de flujo y pasos, con una categoría opcional.

```mermaid
erDiagram
    AUTH_USER ||--o| POCKLY_PROFILES : owns
    AUTH_USER ||--o| POCKLY_PREFERENCES : owns
    AUTH_USER ||--o{ POCKLY_FAVORITES : saves
    AUTH_USER ||--o{ POCKLY_WORKFLOWS : owns
    AUTH_USER ||--o{ POCKLY_RUNS : owns
    AUTH_USER ||--o| POCKLY_PRODUCTIVITY_VERSIONS : owns
    POCKLY_WORKFLOWS ||--o{ POCKLY_WORKFLOW_STEPS : contains
    POCKLY_WORKFLOWS o|--o{ POCKLY_RUNS : records
    POCKLY_PRODUCTIVITY_VERSIONS ||--o{ POCKLY_TASKS : versions
    POCKLY_PRODUCTIVITY_VERSIONS ||--o{ POCKLY_HABITS : versions
    POCKLY_TASKS ||--o{ POCKLY_TASK_CHECKLIST_ITEMS : contains
    POCKLY_HABITS ||--o{ POCKLY_HABIT_LOGS : tracks
```

El servidor deriva el propietario de la sesión. Las políticas RLS y las claves foráneas compuestas por propietario aíslan las filas y sus relaciones. Las escrituras de flujos y de productividad usan revisiones e identificadores de mutación para detectar cambios concurrentes y tolerar reintentos. El cliente conserva una copia de los cambios simultáneos de flujos y ofrece elegir una versión en los conflictos de tablero y hábitos. La eliminación confirmada por correo borra la cuenta y sus filas asociadas mediante claves foráneas en cascada.

El SDK administra la sesión. El frontend usa únicamente la URL HTTPS y la clave publicable de la rama desplegada. La aplicación de Flow evita cargar el script global de publicidad en el origen que maneja la sesión. Las credenciales AWS, claves administrativas y datos privados deben mantenerse fuera del frontend y de Git.

## Amplify Gen 3

### Backend local

Instala AWS CLI v2 con el subcomando `amplifygen3` y un runtime Docker o Finch. La primera inicialización descarga imágenes públicas. El backend local incluye un buzón Mailpit para probar enlaces de verificación y recuperación.

```sh
# Desde la raíz, donde están amplify.jsonc y migrations/
aws amplifygen3 local run
aws amplifygen3 local status  # en otra terminal
```

Abre las URLs que indica el CLI. El script de desarrollo prepara temporalmente `/amplify-config.json` con los valores públicos de la rama local. El modo local usa sus propios datos y su propio buzón. Detén el entorno local con `aws amplifygen3 local stop`.

[Guía de desarrollo local de AWS](https://docs.aws.amazon.com/amplify/latest/userguide/backend-local.html)

### Preparar una vista previa autorizada

1. Confirma que la cuenta de AWS está en **Basic**, que los excesos están desactivados y que dispone de capacidad para una aplicación y un backend en una región con Gen 3. Una vez autorizado el aprovisionamiento, registra la aplicación con `aws amplifygen3 create` desde la raíz si todavía no existe.
2. Revisa la entrega de logs a CloudWatch y S3 antes de habilitar cada entorno. AWS habilita los logs de base de datos por defecto y muestrea el acceso en producción. Configura en cero la entrega de logs a ambos destinos usando la consola o las opciones de `logs-config edit` indicadas abajo. Comprueba los valores guardados con `aws amplifygen3 logs-config get --env preview`. Mantén los buckets e integraciones adicionales sin configurar.
3. Usa `aws amplifygen3 deploy --env preview` desde la raíz. `amplify.jsonc` selecciona Flow, aplica las migraciones y compila los archivos estáticos con la configuración pública de la rama. Prueba alta, verificación, recuperación, sincronización, aislamiento y eliminación usando dos cuentas de prueba.
4. Autoriza producción y DNS por separado. El entorno `production` tiene una rama de datos y una configuración pública independientes. Mantén las URLs de Vercel y el dominio establecido durante la prueba previa.

```sh
# En el entorno autorizado, después de registrar la aplicación
aws amplifygen3 logs-config edit --env preview \
  --database-log-cwl-sampling-rate 0 --database-log-s3-sampling-rate 0 \
  --access-log-cwl-sampling-rate 0 --access-log-s3-sampling-rate 0 \
  --firewall-log-cwl-sampling-rate 0 --firewall-log-s3-sampling-rate 0
```

[AWS Amplify Gen 3](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-backend.html) · [Configuración de registros](https://docs.aws.amazon.com/cli/latest/reference/amplifygen3/logs-config/edit.html)

### Límites y costos

| Basic | Cupo publicado |
| --- | --- |
| Precio mensual | USD 0 dentro de los cupos del plan |
| Aplicaciones y backends | 25 aplicaciones y 2 backends por cuenta |
| Entornos | 2 por aplicación |
| Compilación y cómputo servidor | 5 horas de vCPU y 400 horas de GB de memoria |
| Backend | 100 horas de BCU por backend, compartidas por sus ramas |
| Base de datos | 2 GB-mes por cuenta y hasta 1 GB-mes por rama |
| CDN y tráfico | 1 millón de solicitudes y 100 GB de transferencia |

El servicio puede pausar recursos al agotar el cupo. El backend Basic también requiere reanudación manual tras siete días de inactividad. El emisor de correo compartido tiene una cuota diaria para verificación y recuperación. CloudWatch Logs tiene un cupo gratuito de 5 GB al mes y cobra los excesos por separado. Route 53 y recursos adicionales como S3 o Bedrock se facturan aparte. El procesamiento por lotes se mantiene en el navegador, y el dominio se conserva con su proveedor actual.

[Precios de AWS](https://aws.amazon.com/amplify/pricing/) · [Cuotas y límites de gasto](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html) · [Correo de cuenta](https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-email.html)

## Verificación

```sh
# Después de compilar packages/shared/, dentro de la aplicación correspondiente
pnpm test --watch=false
pnpm build

# Desde productivity/
node --test tests/backend/postgres.test.mjs
pnpm exec playwright install chromium
pnpm exec playwright test
```

El test PostgreSQL usa PGlite para aplicar las migraciones y verificar RLS, revisiones, relaciones y cascadas. Para probar también la API y el correo administrados, ejecuta el test de integración contra el simulador local. Sustituye las URLs de ejemplo por las que indique `aws amplifygen3 local status`.

```sh
# Desde productivity/ con el backend local en ejecución
POCKLY_AMPLIFY_TEST_URL=http://localhost:3001 \
POCKLY_MAILPIT_TEST_URL=http://localhost:8025 \
POCKLY_FLOW_TEST_URL=http://localhost:4200 \
node --test tests/backend/amplify-local.test.mjs
```

GitHub Actions comprueba las siete aplicaciones, PostgreSQL y Chromium en solicitudes de cambios y en `main`. La matriz verifica la compilación Angular sin la descarga de los pesos del removedor de fondo de Image. El trabajo de integración de CI se ejecuta sin credenciales de AWS. El despliegue se realiza por separado en Amplify.
