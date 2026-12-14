# Desarrollo, Docker/WSL y validación

Consultar el [checkpoint](project-checkpoint.md) para el estado integrado, los escenarios ficticios y sus fronteras de habilitación. Los procedimientos de este documento se aplican al destino autorizado para cada encargo.

Procedimientos contrastados con [compose.yaml](../compose.yaml), [Dockerfile backend](../backend/Dockerfile), [Dockerfile frontend](../frontend/Dockerfile) y [package.json backend](../backend/package.json)/[frontend](../frontend/package.json). Documentar un comando no autoriza ejecutarlo. La CI integrada usa exclusivamente runners estándar GitHub-hosted Ubuntu, sandboxes nuevos y ensayos ficticios; [implementación y límites](ci-implementation.md).

**Pruebas y contribución:** [CONTRIBUTING](../CONTRIBUTING.md) define entrega por rama/PR; el [plan CI-01–07](ci-plan.md) conserva la propuesta histórica y sus criterios. La [implementación CI](ci-implementation.md) está integrada en `main` mediante #14; la [ejecución del merge 39363841602](https://github.com/japh113/plataformaPsicologia/actions/runs/39363841602) aprobó los siete checks. Los PR exclusivamente documentales incluidos en la [allowlist CI](ci-implementation.md#ruta-documental-y-eventos) ejecutan la validación documental y acreditan las suites no aplicables en runners nuevos, con artifacts del commit realmente probado; el resto mantiene la matriz completa.

CI-02 fue comprobado con PR #15; CI-07 con el [ensayo negativo #16](https://github.com/japh113/plataformaPsicologia/pull/16), cerrado sin merge. Protect main exige los siete checks, política estricta y sin bypass; modificar esa configuración requiere autorización propia. Cada ejecución conserva su SHA; los ensayos funcionales requieren autorización y recursos nuevos aislados. Operar Compose/base habitual exige destino y autorización explícitos; leer esta guía no los concede.

## Preparación de entorno local nuevo (solo con autorización)

No hace falta instalar Node.js, npm ni PostgreSQL en el host. Las imagenes de desarrollo usan Node 24 y PostgreSQL 17; las dependencias se instalan con `npm ci` usando los lockfiles propios de `backend/` y `frontend/`.

La raíz no es un paquete npm: se retiraron su manifiesto y lockfile obsoletos en el [encargo posterior a #56](backend-dependency-security.md#retirada-de-la-instalación-raíz-posterior-a-56). No ejecutar `npm ci` ni `npm install` desde raíz; la instalación manual se hace en cada aplicación, como se muestra abajo. Los comandos Docker/Compose sí se lanzan desde raíz y conservan sus contextos por aplicación.

### Requisitos en Windows / Ubuntu WSL 2

- Docker Desktop en modo **Linux containers**, con motor WSL 2.
- Activar **Settings > Resources > WSL Integration > Ubuntu**.
- Se recomienda clonar el repositorio dentro del filesystem de Ubuntu, por ejemplo `~/projects/plataformaPsicologia`, y ejecutar los comandos desde esa terminal. Evitar `/mnt/c` mejora el rendimiento.
- Comprobar `docker version` y `docker compose version`. El entorno tambien puede ejecutarse desde PowerShell con Docker Desktop y el repo accesible.

### Primera ejecucion

Desde la raíz del repositorio, solo en la preparación autorizada de un entorno nuevo y sin sobrescribir un .env existente, crear la configuración local:

```bash
cp .env.example .env
```

En PowerShell: `Copy-Item .env.example .env`.

Completar `POSTGRES_PASSWORD` y `JWT_SECRET` con dos valores aleatorios distintos de al menos 32 bytes. Se puede generar cada valor sin Node en el host:

```bash
docker run --rm node:24-bookworm-slim node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

El archivo `.env` de la raiz esta ignorado por Git. Compose rechaza secretos vacios y solo entrega las variables necesarias a cada servicio. No copiar secretos al frontend: las variables `VITE_*` son publicas. Los `.env` del frontend/backend no se copian a las imagenes ni se montan en los contenedores; este entorno usa unicamente la configuracion declarada en Compose.

Levantar los tres servicios:

```bash
docker compose up --build
```

- App: http://localhost:5173
- API: http://localhost:5000/api
- Salud de API y conexion a PostgreSQL: http://localhost:5000/api/health

La respuesta de salud debe indicar `success: true` y `data.database: "connected"`. Para segundo plano usar `docker compose up --build -d --wait`.

Solo los puertos 5173 y 5000 se publican en `127.0.0.1`. PostgreSQL no publica puertos; esta en una red `internal` compartida solo con el backend. El navegador usa `localhost:5000`, mientras que la API conecta al host interno `db:5432`.

### Inicializacion y persistencia

El volumen nombrado `postgres_data` conserva la base al detener, recrear o reconstruir los contenedores. Solo cuando PostgreSQL crea un directorio de datos nuevo ejecuta `docker/postgres/init.sh`: aplica `schema.sql` y despues `seed.sql` en una unica transaccion con parada ante errores. El healthcheck exige que termine esa inicializacion y que PostgreSQL acepte conexiones TCP antes de arrancar la API.

**El SQL existente no es una migracion inocua**: el esquema incluye cambios de columnas, eliminaciones y normalizaciones; el seed actualiza perfiles, relaciones, citas y notas, y elimina notas duplicadas. No se ejecutan `db:init`, `db:schema`, `db:seed` ni los normalizadores al arrancar el backend o al reiniciar los servicios. Cambiar SQL en el repo no actualiza automaticamente una base existente; cualquier evolucion de esquema requiere revision y ejecucion manual sobre una copia/backup.

Si falla la primera inicializacion, revisar `docker compose logs db`. PostgreSQL no reintenta los scripts sobre un directorio ya creado y el marcador faltante mantiene el servicio no saludable. No crear ese marcador manualmente: corregir el problema y usar un volumen nuevo, conservando el anterior si contiene datos que deban recuperarse.

La contrasena de PostgreSQL se fija al crear el volumen. Cambiarla solo en `.env` no actualiza el usuario de una base existente: restaurar el valor original o cambiarla explicitamente con SQL antes de actualizar la configuracion.

### Trabajo diario y hot reload

```bash
docker compose logs -f
docker compose stop
docker compose start
docker compose down
docker compose up --build
```

`stop` y `down` conservan los datos. No eliminar volúmenes existentes. Los comandos destructivos o cambios al entorno habitual requieren autorización expresa. Para una demo nueva, usar el sandbox aislado descrito abajo, con puertos dinámicos y recursos propios; no detener ni reconstruir el proyecto habitual para hacer espacio.

React/Vite y nodemon observan los cambios con polling para soportar archivos editados desde Windows/WSL. Se montan los directorios fuente y archivos de configuracion en solo lectura desde el contenedor: el editor del host sigue pudiendo modificarlos. `node_modules` vive en las imagenes Linux, sin depender de instalaciones del host ni de volumenes de dependencias que queden desactualizados. Tras cambiar `package.json` o `package-lock.json`, ejecutar `docker compose up --build`.

### Tests y comprobaciones dentro de Docker

Con el entorno ya autorizado y levantado, estas comprobaciones no ejecutan schema/seed ni integración de bases:

```bash
docker compose exec backend npm test
docker compose exec frontend npm test
docker compose exec frontend npm run lint
docker compose exec frontend npm run build
curl --fail http://localhost:5000/api/health
```

En PowerShell puede usarse `Invoke-RestMethod http://localhost:5000/api/health`. El backend tiene tests automatizados de agenda, notas, entrevista, permisos, identidad/contactos y recuperación de contraseña; el frontend dispone de unitarias Node, lint y build. Salud comprueba DB; no usarla en un encargo sin autorización de conexión.

Acceso manual a la base, sin publicar PostgreSQL:

```bash
docker compose exec db psql -U psicopanel -d psicopanel
```

Si 5173 o 5000 están ocupados, identificar el conflicto sin detener procesos ajenos; las demos aisladas usan puertos dinámicos. Para problemas de arranque revisar `docker compose ps` y `docker compose logs db backend frontend`.

Este Compose es exclusivamente de desarrollo local, con cuentas demo conocidas; no es una configuracion de despliegue de produccion.

## Ejecucion manual alternativa

Solo para quienes ya tengan Node y PostgreSQL instalados. Usar `frontend/.env.example` y `backend/.env.example` como referencia. Aplicar esquema y demo **solo sobre una base local nueva y vacia**, despues de revisar el SQL:

```bash
cd backend
npm ci
npm run db:init
npm run dev
```

En otra terminal:

```bash
cd frontend
npm ci
npm run dev
```

En arranques posteriores ejecutar solamente `npm run dev` en cada carpeta.

## Pruebas aisladas y ausencia de npm en WSL

WSL puede no tener node/npm; en la auditoría de A ninguno estaba en PATH. No instalar en host por defecto ni usar contenedores habituales para integrar cambios. Las imágenes existentes de desarrollo usan Node 24 y lockfiles; verificar disponibilidad del motor y elegir ejecución autorizada antes de ensayar.

El proyecto ya dispone de [scripts/clinical-episodes.sh](../scripts/clinical-episodes.sh) y [compose.episodes-test.yaml](../compose.episodes-test.yaml). El wrapper genera proyecto UUID, comprueba recursos nuevos, usa DB tmpfs sin puerto público en red privada y verifica propiedad de imágenes. El modo test ejecuta SQL/runner de episodios, unitarias backend, integración auth/clínica/backoffice/identidad/contactos y lint/build. También ejecuta `frontend npm test`; Chromium se valida por separado y en la [implementación CI](ci-implementation.md). La demo usa puertos loopback dinámicos y datos ficticios; identity-demo no activa episodios o solicitudes nuevas. [Contrato C](contact-changes.md) describe contact-demo/contact-review y sus requisitos.

Solo con alcance de pruebas/demos autorizado, desde raíz:

```bash
bash scripts/clinical-episodes.sh test
bash scripts/clinical-episodes.sh demo
bash scripts/clinical-episodes.sh identity-demo
```

El modo demo muestra URL/cuentas ficticias y deja únicamente sus recursos propios para inspección. Restablecer significa crear otro destino nuevo; no reutilizar bases ni volúmenes. Limpieza solo del proyecto UUID propio y verificado según el procedimiento de [fundamentos 003](clinical-episodes-foundation.md); nunca prune o limpieza de recursos habituales. A no ejecutó el wrapper; B sí lo ejecuta con autorización y destinos nuevos.

`npm test` en backend selecciona unitarias; `npm run test:integration` requiere entorno opt-in aislado y `test:episodes` prueba SQL/runner y sucesoras. Ejecutarlos fuera del destino verificado puede omitir integración por flags: registrar ejecutadas/omitidas y entorno. En la CI integrada en `main`, cualquier omisión inesperada falla el check. No confundir un comando verde con validación de D o permisos por episodio todavía inexistentes.

## Ensayos de fundamentos 008

El encargo posterior a #45 autoriza ensayos solo en destinos nuevos aislados. [Contrato implementado](clinical-episodes-foundation.md#implementación-del-incremento-008--sin-activación) y [resultados](episode-participants-validation.md) distinguen estructura de autorización clínica. El modo test incluye 008 en la suite existente sin modificar los fixtures HTTP legacy.

Modo nuevo: `bash scripts/clinical-episodes.sh participants-demo`. Genera UUID, verifica tmpfs/red privada/cero puertos DB y propiedad de imágenes; instala antes de cargar fixtures. No inicia API/frontend ni activa episodios. Limpiar solo con el comando UUID impreso y nunca conectar esa base a lectores legacy. No instalar 008 en el entorno habitual ni suplir npm modificando el host.

## Ensayos 2A-SEC / 009

El mismo modo test incluye 009 en bases UUID nuevas del clúster aislado, con LOGIN lector real y propietario NOLOGIN. [Contrato de aprovisionamiento, comandos y pruebas](private-note-read-eligibility.md#2a-sec--revocaciones-con-privilegios-mínimos). target 009 exige --account-reader en instalación, rol preaprovisionado restringido y tablas públicas vacías salvo ledger. Nunca usar el rol de inicialización habitual como prueba de mínimo privilegio ni ejecutar 009 sobre esa base. No instalar herramientas en host ni cambiar Compose habitual.

## Inicialización, migraciones y evidencia

- Docker PostgreSQL nuevo aplica schema+seed y 001/002 mediante [init.sh](../docker/postgres/init.sh). El marcador solo se crea al terminar; no crearlo manualmente ni borrar el volumen tras un fallo.
- `db:schema` ejecuta baseline más 001/002 y `db:seed` datos demo; **no son upgrades**. No repetirlos sobre bases existentes ni ejecutarlos por un cambio documental.
- `db:init:production` rechaza base no vacía y no carga demo. Instala schema/001/002, no 003. No ejecutarlo ahora ni confundirlo con despliegue.
- 003 tiene runner de destino explícito, checksums/ledger/huella, y no se aplica por reiniciar Docker. Procedimientos específicos en [clinical-episodes-foundation.md](clinical-episodes-foundation.md); 001/002 en [integridad](clinical-data-integrity.md) y [autenticación](authentication-security.md).
- D1 conserva 001–005 y sus entradas/hashes, agrega 006 al manifiesto; no, asumir despliegue, inferir históricos ni ejecutar normalizadores como reparación. 004 de B y 005 de C están integradas y validadas aisladamente; 006 de D1 prepara persistencia privada en el [plan](identity-directory-delivery-plan.md). Runner actual admite targets explícitos 003/004/005/006.
- Mantener secretos fuera de logs/commits/frontend. Las cuentas demo se restringen al modo local explícito; nunca copiarlas o habilitarlas en producción.

## Validaciones según tipo de cambio

Markdown: revisar diff, referencias a archivos/fragmentos, IDs y estados aprobado/propuesto/implementado. No ejecutar manualmente integración, SQL o demos para validar enlaces. La [auditoría documental A](documentation-audit.md) conserva su corte histórico. La CI conserva los siete checks también para PR documentales, sin filtros de paths; solo la [allowlist verificada](ci-implementation.md#ruta-documental-y-eventos) permite suites no aplicables; verificar su ejecución vigente y la procedencia de sus artifacts según el [plan y criterios](ci-plan.md).

Código funcional: unitarias backend, integración HTTP/PostgreSQL pertinente en destino nuevo, lint/build frontend y demo ficticia ADR-019 del alcance, con evidencia reproducible. Si afecta agenda, revisar citas, disponibilidad y espera en frontend/backend; si afecta identidad, todos los escritores/lectores legacy y regresión JWT/backoffice. No retrasar pruebas hasta otra etapa.

Los reportes [de autenticación](authentication-security.md) y [de 003](clinical-episodes-validation.md) preservan evidencia histórica; no presentarla como ejecutada de nuevo ni reutilizar conteos de dependencias como estado vigente.

## Ensayo de admisión autoadministrada 014

Solo en destino nuevo autorizado: `bash scripts/clinical-episodes.sh admission-demo`. [Contrato, cuentas ficticias y recorrido](stage2a-identity-directory-intake.md#implementación-del-primer-incremento-autoadministrado--014). El wrapper prepara SQL 001–014 antes de fixtures, acuerdo real 013 y una asignación propuesta a episodio `prepared`; no concede clínica legacy ni instala sobre bases habituales. `test` incluye regresión 014/013/legacy, unitarias y lint/build. CI incorpora la demo Chromium ADM al check browser existente, con recursos nuevos y limpieza propia; flags apagados por defecto, sin herramientas instaladas en host.

## Ensayo de entrevista dirigida 017

Solo destinos nuevos ficticios autorizados. `bash scripts/clinical-episodes.sh test` incluye SQL/HTTP de ambas modalidades, permisos/privacidad, resolución aceptada/rechazada y carreras; frontend test/lint/build. `bash scripts/clinical-episodes.sh admission-demo` instala 017 antes de fixtures y permite seleccionar «Dirigida por el profesional» en Admisiones. Desde el mismo acuerdo preparar otro episodio y asignación: PAC acepta `fictional-directed-v1`; PSI declara realización, incorpora declaraciones, valora privadamente y valida expresamente; PAC consulta y solicita rectificación. No hay datos clínicos reales, agenda ni activación. Chromium ADM01–ADM20 conserva autoadministrada/016 y añade el recorrido dirigido. El harness requiere otro proyecto nuevo propio para la demo, sin reutilizar el clúster usado por integración. [Contrato](stage2a-identity-directory-intake.md#entrevista-individual-dirigida-ficticia--017) y [evidencia vigente](project-checkpoint.md).

## Continuidad individual de agenda

Para un destino nuevo ficticio autorizado, iniciar la demo de admisión con la agenda sucesora. El wrapper conserva su proyecto UUID, base tmpfs y red privada. La ficha de `bp4` y `bq5` parte de entrevista validada y permite aceptar tratamiento, iniciar, completar la primera cita y reservar las posteriores.

```bash
FIRST_CONSULTATION_ENABLED=true CONSULTATION_CONTINUITY_DEMO=true bash scripts/clinical-episodes.sh admission-demo
```

La [suite HTTP/PostgreSQL](../backend/test/episode-agenda.integration.test.js) se ejecuta en la matriz existente de integración. Chromium CARE usa la misma sucesora y amplía la regresión con CARE05 en escritorio y móvil. [Contrato de agenda](stage2a-identity-directory-intake.md#agenda-individual-por-episodio)

## Demo del expediente activo

Crear un destino ficticio nuevo con el mismo wrapper de admisión.

```bash
FIRST_CONSULTATION_ENABLED=true CONSULTATION_WORKSPACE_DEMO=true bash scripts/clinical-episodes.sh admission-demo
```

Abrir la URL de loopback que imprime el wrapper y usar `Episode-Demo-Only-284!` con las cuentas ficticias de la tabla.

| Cuenta | Recorrido |
| --- | --- |
| `bp1@bilateral.invalid` y `bq1@bilateral.invalid` | Entrevista propuesta y siguiente acción de incorporación. |
| `bp4@bilateral.invalid` | En Mis pacientes abrir bq5. Revisar Resumen y luego abrir Notas para localizar una sesión pendiente, un borrador y una nota finalizada con adenda. En Citas, filtrar por completadas, avanzar de página, cambiar a otra pestaña y volver. Abrir Documentos para consultar la vinculación y localizar Gestionar atención. En la ficha de bq6, comprobar la última sesión y la ausencia de reservas próximas. |
| `bq5@bilateral.invalid` y `bq6@bilateral.invalid` | En Mi atención abrir la ficha y recorrer Resumen, Citas y Documentos. Revisar citas propias y documentos de incorporación autorizados. |

Para comprobar la concurrencia, abrir el mismo borrador con bp4 en dos navegadores, guardar una edición en el primero e intentar guardar en el segundo. Usar la consulta de la versión vigente antes de decidir sobre el cambio local. Cerrar los navegadores y ejecutar el comando `cleanup` con el UUID exacto impreso por esa ejecución. El wrapper verifica la propiedad del proyecto antes de retirar sus recursos.

Para probar las transiciones, alternar entre Resumen, Notas y Citas y observar el indicador y la entrada de la vista. Con teclado, usar flechas para recorrer las pestañas y Enter o Espacio para abrirlas. Abrir y cerrar un panel de Documentos y el editor de una sesión. Repetir con la preferencia de movimiento reducido activada.

[Ficha profesional en escritorio](evidence/human-care-clinical-v2/resumen-profesional-escritorio.png) · [Ficha con una sesión](evidence/human-care-clinical-v2/resumen-una-sesion-escritorio.png) · [Nota finalizada y adenda](evidence/human-care-clinical-v2/nota-con-adenda-escritorio.png) · [Mi atención en móvil](evidence/human-care-clinical-v2/mi-atencion-movil.png) · [Capturas](evidence/human-care-clinical-v2/)

### Distribución visual del Hito 4.2

El contenedor privado tenía un máximo de 106 rem y las fichas dentro de Vinculaciones otro de 80 rem. Directorio se limitaba a 72 rem. Las superficies de trabajo ahora comparten un margen fluido de 16 a 32 px y las medidas internas se ajustan al tipo de contenido. La comparación de escritorio conserva la navegación lateral, el tratamiento de próxima consulta y última sesión, y la estructura de reservas, notas y cronología. En la vista del paciente las reservas comparten el ancho con la cronología. [Antes a 1440 px](evidence/expediente-cabecera/resumen-profesional-escritorio.png) · [Después a 1440 px](evidence/distribucion-4-2/resumen-profesional-1440.png) · [Patrones de distribución](product/decisions.md#human-care-clinical)

Las capturas se tomaron en la aplicación ejecutada con datos ficticios.

- Fichas y cabeceras. [Profesional a 2560 px](evidence/distribucion-4-2/ficha-profesional-2560.png) · [Paciente a 1920 px](evidence/distribucion-4-2/ficha-paciente-1920.png) · [Profesional en móvil](evidence/distribucion-4-2/ficha-profesional-390.png) · [Paciente en móvil](evidence/distribucion-4-2/ficha-paciente-390.png)
- Tarjetas. [Mis pacientes antes del refinamiento](evidence/human-care-clinical-v2/mis-pacientes-escritorio.png) · [Mis pacientes con dos resultados](evidence/distribucion-4-2/mis-pacientes-varios-2560.png) · [Con un resultado](evidence/distribucion-4-2/mis-pacientes-uno-2560.png) · [Mis pacientes en móvil](evidence/distribucion-4-2/mis-pacientes-movil.png) · [Mi atención en móvil](evidence/distribucion-4-2/mi-atencion-movil.png)
- Distribución de espacios de trabajo y tableros. [Inicio profesional](evidence/distribucion-4-2/inicio-profesional-1920.png) · [Inicio del paciente](evidence/distribucion-4-2/inicio-paciente-1920.png) · [Agenda](evidence/distribucion-4-2/agenda-1920.png) · [Invitaciones y vinculaciones](evidence/distribucion-4-2/vinculaciones-1920.png) · [Directorio](evidence/distribucion-4-2/directorio-2560.png) · [Backoffice](evidence/distribucion-4-2/backoffice-1920.png)
- Lectura, edición y acceso. [Mi cuenta](evidence/distribucion-4-2/mi-cuenta-1920.png) · [Editor de notas](evidence/distribucion-4-2/editor-de-notas.png) · [Bienvenida](evidence/distribucion-4-2/bienvenida-escritorio.png) · [Inicio de sesión en móvil](evidence/distribucion-4-2/inicio-sesion-movil.png)

### Cierre de 4.2 en la demo

Con `bp4@bilateral.invalid`, combina **En tratamiento**, **Por documentar** y **Sin próxima cita** para ver a bq6. Cada indicador deja fuera su propia categoría al contar y mantiene la búsqueda y los demás criterios. Un acuerdo cuenta una vez si al menos un episodio cumple toda la combinación. El guion indica cobertura por confirmar. Busca «bq5» sin retirar los filtros, quita **Sin próxima cita** para recuperar la coincidencia y usa **Limpiar filtros** para volver al listado. Con teclado, abre el menú con Enter o flecha abajo, recorre las opciones con las flechas, elige con Enter y cierra con Escape. **Expedientes autorizados** aparece en un panel secundario cuando hay registros disponibles.

Abre bq5 y entra en **Notas**. Recorre los grupos mensuales y la paginación del episodio de 113 citas. Combina **Mes específico** con **Borrador privado**. El estado **Original privado** está disponible si el episodio cuenta con originales. Abre la nota finalizada para consultar su adenda. La lista recibe el estado documental, mientras que el editor consulta las adendas de la nota abierta. Los conteos corresponden únicamente a la página cargada.

En **Citas**, navega entre meses, alterna los estados y elige **Historial completo** para consultar cualquier fecha. El inicio y fin de mes se consultan mediante fechas inclusivas de la agenda de Los Ángeles. Los modos **Próximas reservas**, **Actividad anterior** y **Rango de fechas** conservan su alcance. Entra con `bq5@bilateral.invalid` para revisar el mismo historial desde Mi atención y comprobar la separación de audiencias. El Directorio usa un proyecto ficticio separado. El wrapper `bash scripts/clinical-episodes.sh directory-demo` imprime su ruta pública.

Capturas de la consolidación de filtros y exploradores con la demo ficticia.

- Mis pacientes. [Indicadores y tarjetas](evidence/exploradores-4-2/mis-pacientes-escritorio.png) · [Menú contextual](evidence/exploradores-4-2/menu-contextual.png) · [Tres filtros combinados](evidence/exploradores-4-2/tres-filtros.png) · [Móvil](evidence/exploradores-4-2/mis-pacientes-movil.png)
- Notas. [Grupos cronológicos y paginación](evidence/exploradores-4-2/notas-por-mes.png) · [Mes y borrador](evidence/exploradores-4-2/notas-borrador.png) · [Móvil](evidence/exploradores-4-2/notas-profesional-movil.png)
- Citas. [Reservas e historial mensual](evidence/exploradores-4-2/citas-escritorio.png) · [Historial completo](evidence/exploradores-4-2/citas-historial-completo.png) · [Mi atención](evidence/exploradores-4-2/mi-atencion-movil.png) · [Citas del paciente en móvil](evidence/exploradores-4-2/citas-paciente-movil.png)

Capturas del corte previo de indicadores y Directorio.

- Indicadores. [Escritorio](evidence/cierre-4-2/mis-pacientes-indicadores.png) · [Menú contextual](evidence/cierre-4-2/menu-documentacion.png) · [Filtro seleccionado](evidence/cierre-4-2/filtro-rapido-seleccionado.png) · [Filtro y búsqueda](evidence/cierre-4-2/resultados-filtrados.png) · [Sin coincidencias](evidence/cierre-4-2/sin-coincidencias.png) · [Móvil](evidence/cierre-4-2/mis-pacientes-movil.png)
- Superficies. [Ficha activa](evidence/cierre-4-2/ficha-activa.png) · [Directorio centrado en escritorio](evidence/cierre-4-2/directorio-centrado-2560.png) · [Directorio en móvil](evidence/cierre-4-2/directorio-movil.png)


### Estabilidad de la ficha y presentación de Notas y Citas

En la demo, abre bq5 con la cuenta profesional. **Notas** abre el mes actual si está en la página y contrae los anteriores. Puedes desplegar un grupo con Enter, combinar el selector de período con los botones de estado y avanzar de página. **Citas** conserva una columna de acciones en escritorio y coloca los botones debajo de los datos de su fila en pantallas estrechas. Los filtros y grupos se mantienen durante la revalidación del mismo historial.

Se observaron ventanas de 34 segundos por pestaña. En el corte anterior, la comprobación de consulta cada ocho segundos deshabilitaba controles en Resumen y trataba cada respuesta como una consulta inicial del historial abierto. Notas y Citas mostraron cuatro cargas visibles por ventana. La entrevista desplegada en Documentos reemplazaba su contenido al consultar de nuevo. El ajuste actualiza los datos en el mismo ámbito, conserva su contenido durante la comprobación y lo retira si la lectura falla, cambia de ámbito o deja de estar autorizada. Se observó el mismo ritmo de revalidación en consulta e historial. La lectura bilateral que solo usan los listados pasó de diez peticiones en las cuatro ventanas profesionales a cero. [Medición por pestaña](evidence/estabilidad-4-2/revalidacion.json)

- Notas. [Mes actual y anteriores](evidence/estabilidad-4-2/notas-grupos-escritorio.png) · [Período y estado combinados](evidence/estabilidad-4-2/notas-filtros-combinados.png) · [Móvil](evidence/estabilidad-4-2/notas-movil.png)
- Citas. [Tabla con los tres estados y Cancelar cita](evidence/estabilidad-4-2/citas-historial-escritorio.png) · [Profesional en móvil](evidence/estabilidad-4-2/citas-profesional-movil.png) · [Paciente en móvil](evidence/estabilidad-4-2/citas-paciente-movil.png)

### Selectores temporales de Notas y Citas

[`TemporalPicker.jsx`](../frontend/src/components/TemporalPicker.jsx) comparte el campo, los iconos y el panel para listas de opciones, mes y año y fechas individuales. Ambas vistas usan los mismos tokens y mantienen alineadas las etiquetas en una rejilla de ancho contenido. Los calendarios de sistema de `date` y `month` cambian con el navegador y su idioma. El componente usa Popover de HTML para mostrar paneles propios en español con cierre exterior y Escape. Los botones permiten elegir con teclado y tacto y devuelven el foco al campo al confirmar o cerrar con Escape. [Popover de HTML](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API/Using) · [Patrón de teclado para calendarios](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/)

Para reutilizarlo, integra `TemporalSelect` con opciones y valor controlados o `TemporalDatePicker` con un valor `AAAA-MM`, `AAAA-MM-DD` o vacío. Usa `monthOnly` para elegir mes y año. `Hoy` y `Este mes` toman la fecha civil de Los Ángeles. El consumidor conserva la validación del rango y su coordinación de lecturas. `EpisodeHistory` mantiene los límites inclusivos y reinicia su cursor al elegir otro período. El alcance actual es Notas y el historial de Citas, incluida la vista del paciente.

- Notas. [Opciones de período](evidence/selectores-4-2/notas-periodo.png) · [Mes y año](evidence/selectores-4-2/notas-mes.png) · [Calendario de rango](evidence/selectores-4-2/notas-calendario.png)
- Citas. [Opciones del historial](evidence/selectores-4-2/citas-periodo.png) · [Mes y año](evidence/selectores-4-2/citas-mes.png) · [Período en móvil](evidence/selectores-4-2/citas-paciente-movil.png) · [Calendario del paciente en móvil](evidence/selectores-4-2/citas-rango-movil.png)

### Recuperación del editor de sesión

El editor conserva en memoria sus cambios y el intento de escritura mientras se verifica el mismo ámbito de sesión, profesional, episodio, asignación y cita. Durante una interrupción temporal se retira el contenido del DOM y el diálogo ofrece volver a verificar el acceso. Las lecturas del contexto y el detalle recuperan la ficha. Una lectura autorizada de la documentación de la cita vuelve a habilitar el editor. Una denegación efectiva, un cambio de ámbito o el cierre confirmado descartan la copia local.

El intento se registra antes de iniciar el POST. Si su respuesta queda indeterminada, el profesional puede confirmar el resultado con el mismo identificador, contenido, referencias y revisión. La recuperación del acceso solo realiza lecturas. Si una revisión vigente cambió mientras se conservaban cambios locales, se usa la comparación de versiones del editor. El estado local se pierde al cerrar o recargar la página.

La prueba [`care-editor-recovery-ui-review.cjs`](../scripts/care-editor-recovery-ui-review.cjs) usa una fixture ADR-019 nueva con `CONSULTATION_WORKSPACE_DEMO=true`. Ejecuta el script con Chromium y Playwright fijados en CI, desde la red del proyecto de la fixture, con `DEMO_API_PORT` y `REVIEW_FRONTEND_IP` del proyecto y un directorio de salida propio en `/evidence`. El resultado registra los casos y el número de eventos inesperados. [Reproducción sobre el HEAD auditado](evidence/correctivo-p2-42/reproduccion.json) · [Prueba del correctivo](evidence/correctivo-p2-42/recuperacion.json) · [Suspensión en escritorio](evidence/correctivo-p2-42/suspension-escritorio.png) · [Suspensión en móvil](evidence/correctivo-p2-42/suspension-movil.png)

### Demo de Agenda — Bloque 1

El wrapper verifica un proyecto nuevo con base ficticia en tmpfs, red de datos privada y PostgreSQL sin puerto publicado. Instala SQL 027 antes de preparar casos. La aplicación abre en loopback con un puerto dinámico.

```bash
FIRST_CONSULTATION_ENABLED=true CONSULTATION_AGENDA_DEMO=true bash scripts/clinical-episodes.sh admission-demo
```

1. Entra como `bp4@bilateral.invalid` con la contraseña impresa por el wrapper. Inicio muestra citas de hoy, pendientes de documentación y la próxima cita de cada atención. **Agendar cita** abre el formulario compartido. Desde **Abrir Agenda**, comprueba que la **Vista amplia** presenta las citas debajo. En **Configurar agenda**, activa **Vista con panel lateral** y prueba **Semanal** y **Mensual**. En una pantalla estrecha la composición vuelve a ser vertical.
2. Selecciona en el calendario el día situado cinco días después de instalar la demo. El listado incluye reservas de bq5 y bq6. Activa **Programadas** y **Completadas** en la vista mensual. Retira uno de los estados, pulsa dos veces una fecha para alternarla y prueba **Limpiar filtros**. En el mes anterior hay más de veinte citas para comprobar la paginación. Vuelve al día de bq5, abre **Ver ficha** y vuelve a Agenda. En su menú, abre **Reprogramar** y elige las 12:00 del mismo día. **Ver cambios** muestra la hora anterior con su referencia temporal.
3. Abre **Agendar cita**, elige un paciente, despliega la fecha y consulta la cuadrícula. Cambiar fecha o paciente retira la selección anterior. En **Configurar agenda**, comprueba el acceso a horarios y excepciones y abre **Zona horaria**. Busca `UTC` y confirma después de leer el aviso. **Consultar cita** enfoca el conflicto autorizado. `America/Phoenix` conserva la cobertura inicial de la demo.
4. Busca la cita pendiente de bq5 de hace dos días. Usa **Registrar inasistencia** y luego **Corregir a completada**. En **Ver cambios**, comprueba la secuencia, los estados y la atribución disponible. En una primera cita completada con dependencias, comprueba que la asistencia permanece protegida.
5. Entra como `bq5@bilateral.invalid` para ver citas de dos profesionales. En móvil, abre **Ver mis citas** y comprueba la identidad del profesional, la referencia original y la hora del dispositivo cuando difiera. Prueba los filtros, la navegación a la ficha y el regreso. `bq3@bilateral.invalid` muestra Inicio sin reservas. `bp3@bilateral.invalid` muestra Inicio profesional sin citas de hoy.

El wrapper imprime el identificador para limpiar exclusivamente los recursos de esta demo. [Contrato](stage2a-identity-directory-intake.md#consolidación-de-agenda--bloque-1)

La [revisión con Chromium](../scripts/agenda-block-one-ui-review.cjs) usa la imagen y dependencias fijadas en [CI](../scripts/ci/versions.json), desde la red privada de una demo nueva. Recibe `AGENDA_FRONTEND=http://frontend.localhost:5173`, `AGENDA_FRONTEND_IP` del contenedor, `AGENDA_API_ORIGIN` de la API loopback impresa por el wrapper y `AGENDA_API_TARGET=http://api:5000`. Monta el script y un directorio de salida escribible en `/review`. Monta las dependencias Playwright del repo en el contenedor y pásalas mediante `NODE_PATH`.

#### Evidencia del correctivo del Draft PR #96

- Distribución B predeterminada y adaptación vertical. El listado de escritorio mantiene la posición de las acciones por fila. [Vista amplia](evidence/agenda-bloque-1-correctivo/agenda-profesional.png) · [Profesional en pantalla estrecha](evidence/agenda-bloque-1-correctivo/agenda-profesional-vertical.png) · [Paciente en móvil](evidence/agenda-bloque-1-correctivo/agenda-paciente.png) · [Citas del paciente](evidence/agenda-bloque-1-correctivo/agenda-paciente-citas.png)
- Distribución A temporal con el mismo calendario, filtros y listado contextual de varias citas. [Semanal](evidence/agenda-bloque-1-correctivo/agenda-lateral-semanal.png) · [Mensual](evidence/agenda-bloque-1-correctivo/agenda-lateral-mensual.png) · [Indicadores y filtro abierto](evidence/agenda-bloque-1-correctivo/agenda-filtros.png)
- Búsqueda de zona y consulta de citas afectadas por un rechazo. [Selector](evidence/agenda-bloque-1-correctivo/zona-selector.png) · [Conflictos](evidence/agenda-bloque-1-correctivo/zona-conflicto.png)
- Reprogramación el mismo día con paneles opacos, confirmación idempotente e historial de asistencia. [Fecha](evidence/agenda-bloque-1-correctivo/reprogramacion-fecha.png) · [Hora](evidence/agenda-bloque-1-correctivo/reprogramacion-hora.png) · [Asistencia](evidence/agenda-bloque-1-correctivo/agenda-asistencia.png) · [Resultado de Chromium](evidence/agenda-bloque-1-correctivo/results.json)

El artifact del navegador del intento 1 del run 48709946629 registró `ADM26` con tiempo agotado y un error de página. El escenario buscaba la sección de consulta de la admisión. `FirstConsultation` evaluaba `detail.agendaTimeZone` al montar el panel, antes de que llegara el detalle. La evaluación ahora depende de que el detalle esté disponible. Pasaron en Chromium los 26 escenarios de admisión, incluido `ADM19`, los cinco de continuidad y los 11 de invitaciones, incluido `VIN02`. La suite de continuidad accede al selector de fecha vigente y sigue comprobando el regreso a Agenda y el estado de las reservas. [Job de navegador de referencia](https://github.com/japh113/plataformaPsicologia/actions/runs/48709946629/job/149730429799) · [Resultados locales por escenario](evidence/agenda-bloque-1-correctivo/browser-regressions.json)

#### Evidencia de la consolidación UX de Agenda e Inicio

En el HEAD de referencia, Chromium midió 171 píxeles visibles para 362 píxeles de calendario dentro de Agendar cita. El selector calculaba el máximo vertical con el espacio que quedaba encima o debajo del control en el diálogo. El calendario integrado permite desplazar el diálogo completo y deja sus semanas visibles juntas. [Recorte reproducido](evidence/agenda-inicio-ux/calendario-base-recortado.png)

En CARE04, al confirmar el retiro de la entrevista la ficha descarta el detalle anterior y actualiza el contexto de atención. La verificación lee la respuesta de retiros al capturarla y comprueba que se conserva el historial, la tupla de asignación, episodio y consentimiento y la ausencia de una nueva consulta al detalle revocado.

- [Semana amplia](evidence/agenda-inicio-ux/agenda-profesional.png) · [Mes amplio](evidence/agenda-inicio-ux/agenda-amplia-mensual.png) · [Panel lateral](evidence/agenda-inicio-ux/agenda-lateral-semanal.png) · [Composición vertical](evidence/agenda-inicio-ux/agenda-profesional-vertical.png)
- [Filtros múltiples](evidence/agenda-inicio-ux/agenda-filtros.png) · [Listado paginado](evidence/agenda-inicio-ux/agenda-paginacion.png) · [Configurar agenda](evidence/agenda-inicio-ux/agenda-configuracion.png)
- [Selector de paciente](evidence/agenda-inicio-ux/agenda-selector-paciente.png) · [Calendario de reserva](evidence/agenda-inicio-ux/agenda-calendario-reserva.png) · [Cuadrícula de horas](evidence/agenda-inicio-ux/agenda-horarios-reserva.png) · [Reprogramación](evidence/agenda-inicio-ux/reprogramacion-hora.png)
- [Inicio profesional](evidence/agenda-inicio-ux/inicio-profesional.png) · [Inicio sin citas de hoy](evidence/agenda-inicio-ux/inicio-profesional-sin-citas.png) · [Inicio paciente](evidence/agenda-inicio-ux/inicio-paciente.png) · [Inicio sin reserva](evidence/agenda-inicio-ux/inicio-paciente-sin-reservas.png) · [Citas en móvil](evidence/agenda-inicio-ux/agenda-paciente-citas.png) · [Resultados de Chromium](evidence/agenda-inicio-ux/results.json)

#### Prueba de los refinamientos de cierre

1. Como `bp4@bilateral.invalid`, combina las tarjetas y los filtros visibles de asistencia, cancelación e inasistencia. Abre Configurar agenda, entra al formulario semanal, cambia un horario y vuelve al menú. Al abrirlo de nuevo, el borrador sigue disponible.
2. En Excepciones y bloqueos, prueba un día, un período y un horario especial. Bloquear un día con una cita confirmada debe mostrar el conflicto y mantener el formulario abierto. Guardar un cambio compatible lleva de vuelta al menú. Puedes editar y eliminar fechas configuradas desde el mismo diálogo.
3. Como `bq5@bilateral.invalid`, compara las próximas citas de Inicio con Mis citas y las fichas de ambos profesionales. Cambia Diseño de vista y reduce el ancho para comprobar la composición vertical. Consulta Gestionar atención desde Documentos y el acceso general de retirada desde Mi atención.

- [Filtros secundarios](evidence/agenda-cierre/agenda-filtros-secundarios.png) · [Configuración y vistas](evidence/agenda-cierre/agenda-configuracion.png) · [Disponibilidad semanal](evidence/agenda-cierre/disponibilidad-semanal.png)
- [Bloquear un día](evidence/agenda-cierre/excepciones-bloquear-dia.png) · [Bloquear varios días](evidence/agenda-cierre/excepciones-bloquear-periodo.png) · [Horario especial](evidence/agenda-cierre/excepciones-horario-especial.png)
- [Inicio profesional](evidence/agenda-cierre/inicio-profesional.png) · [Agenda](evidence/agenda-cierre/agenda-profesional.png) · [Mis pacientes](evidence/agenda-cierre/cabecera-mis-pacientes.png)
- [Inicio paciente](evidence/agenda-cierre/inicio-paciente.png) · [Mis citas](evidence/agenda-cierre/cabecera-mis-citas.png) · [Panel lateral](evidence/agenda-cierre/mis-citas-panel-lateral.png) · [Mi atención](evidence/agenda-cierre/cabecera-mi-atencion.png) · [Gestionar atención](evidence/agenda-cierre/gestionar-atencion-paciente.png) · [Resultados de Chromium](evidence/agenda-cierre/results.json)

El artifact del [navegador del corte anterior](https://github.com/japh113/plataformaPsicologia/actions/runs/48891358201) identificó `3ba3cb3e9b0a68fd70ddf68ce3e3795f7218185c` y registró CARE04 satisfactorio. El registro local anterior conserva el código 404 adicional. El diagnóstico de ese intento situó una respuesta en una lectura de detalle de consulta con el identificador redactado. El registro disponible no permite comprobar si correspondía a la misma asignación ni cuándo se inició respecto de la revocación. La repetición del cierre pasó CARE01–CARE05 con las aserciones vigentes y sin ese evento. La instrumentación de CARE04 permite distinguir esos datos si vuelve a ocurrir.

#### Verificación focalizada de CARE04

El mismo HEAD `17c48af8e0adb80f3410e2ffab02068c52fa876a` pasó CARE01–CARE05 en una ejecución remota y falló en CARE04 en otra. El artifact fallido registra la categoría `assertion` y ningún evento inesperado de CARE04. El índice de la captura sitúa el fallo antes de completar la captura del historial del paciente. El artifact carece del diagnóstico privado necesario para atribuirle una línea exacta. [Ejecución satisfactoria](https://github.com/japh113/plataformaPsicologia/actions/runs/49148130197) · [Artifact fallido](https://github.com/japh113/plataformaPsicologia/actions/runs/49148132505/artifacts/16691205642)

En Chromium aislado, se retuvo el cuerpo de la primera lectura de referencias de retiro iniciada después del 200 de revocación. Tras recibir las cabeceras 200 de esa lectura, se liberó la actualización del contexto de atención. La ficha canceló la lectura en curso y completó la siguiente. El driver original falló al leer el cuerpo cancelado con `Network.getResponseBody`, registró `assertion` y guardó la captura de fallo en la posición 21, sin eventos inesperados. Esto reproduce un mecanismo compatible con el informe remoto.

CARE04 espera la finalización de una lectura iniciada después de la confirmación de la revocación y comprueba el 200, la referencia exacta de asignación, episodio y consentimiento, el historial y la acción autorizada de retiro. Conserva las comprobaciones de aislamiento, de respuesta tardía y de ausencia de nuevas lecturas del detalle revocado. Al repetir la misma cancelación controlada con este cambio, pasaron CARE01–CARE05 sin eventos inesperados.

#### Correctivos de auditoría de Agenda

En el HEAD auditado `ad26db848e4bfd76cb2fcf96f0077d2c824748e7`, el ensayo HTTP/PostgreSQL reprogramó una cita y luego canceló con el payload de la confirmación anterior. La cancelación respondió 200 y dejó la misma cita en la fecha nueva con estado cancelado y revisión 2.

En ese mismo HEAD, Inicio contó la reserva del 18 de diciembre a las 18:00 de Los Ángeles al consultar el día 19 en UTC. Agenda devolvió cero filas. El correctivo devuelve el identificador exacto, con los datos de la reserva en su referencia original.

El [ensayo HTTP/PostgreSQL](../backend/test/episode-agenda.integration.test.js) comprueba los dos órdenes bajo la guarda compartida, HTTP 409 con el horario vigente, la nueva confirmación, el recibo y su replay exacto, el rechazo por reutilizar el identificador con otra revisión y la cancelación propia en atención restringida. La instalación y reaplicación de 027 se verifican en PostgreSQL nuevo.

La [regresión focalizada de Chromium](../scripts/agenda-p2-ui-review.cjs) usa la demo ADR-019 de Agenda y el navegador fijado en CI. El runner recibe `REVIEW_BASE=http://frontend.localhost:5173` y `REVIEW_FRONTEND_IP` del mismo proyecto, con acceso a `http://api:5000` desde su red interna. El ensayo amplía la disponibilidad mediante el escritor autorizado y usa los comandos de reserva, reprogramación y zona de la aplicación. Compara la reserva de las 18:00 de Los Ángeles con el día siguiente a las 02:00 UTC y comprueba los identificadores exactos al cruzar el mes en ambas direcciones, el regreso desde ficha y la recuperación ante lecturas parciales u obsoletas. También verifica el conflicto de cancelación, el diálogo invalidado por actualización, la pérdida del recibo y el replay manual después de HTTP 429.

La repetición focalizada pasó ambos P2. En el caso de diciembre, Agenda presentó una fila con el identificador esperado. La prueba del diálogo recibió el 409 previsto y la reconciliación recibió el 429 simulado con el mismo identificador, payload y revisión en los tres envíos. HTTP/PostgreSQL pasó 28 pruebas y la suite frontend pasó 127, incluida la paginación por identificadores exactos en el conjunto del día.

### Demo de Agenda — Bloque 2

El wrapper aprovisiona SQL 028 antes de sembrar la demo ficticia en un proyecto nuevo. Usa PostgreSQL privado en tmpfs y publica la aplicación en loopback.

```bash
FIRST_CONSULTATION_ENABLED=true CONSULTATION_AGENDA_OPERATIONS_DEMO=true bash scripts/clinical-episodes.sh admission-demo
```

1. Entra como `bp4@bilateral.invalid` con la contraseña del wrapper. En **Agendar cita**, selecciona `bq5` y activa **Repetir consulta**. Propón tres seguimientos a las 12:00 con inicio dentro de dos días e intervalo de una semana. Revisa la zona y confirma. Repite la propuesta para `bq6` para ver la indisponibilidad del turno.
2. Desde la primera cita de la serie, abre **Gestionar serie**. Reprograma solo esa cita y comprueba el indicador **En serie**. Vuelve a abrir el diálogo y reprograma esta y las siguientes pendientes. Revisa después una cancelación conjunta. Comprueba que las citas canceladas siguen en Agenda.
3. Selecciona el día situado 12 días después de instalar la demo. El turno de las 11:00 está ocupado por `bq5`. Añade un seguimiento de `bq6` y una primera consulta de `bq7` a ese turno. Cambia el orden. Cancela la cita de `bq5` y abre **Lista de espera**. Reserva manualmente para `bq7`. La cita cancelada se conserva y la nueva primera consulta tiene su propia identidad. Inicio ofrece el acceso contextual cuando queda un turno elegible para el mismo día.
4. Abre la ficha profesional de `bq5` y registra dos consultas por semana. En otra sesión como `bq5@bilateral.invalid`, abre **Mi atención**, revisa la frecuencia en la cabecera y distingue las próximas reservas del historial. Comprueba el recorrido en escritorio y pantalla estrecha.

El [ensayo HTTP/PostgreSQL](../backend/test/episode-agenda.integration.test.js) instala 028 tras comprobar el ledger anterior. Usa la guarda y `pg_stat_activity` para ordenar escritores. Incluye confirmación obsoleta, colisiones entre series, reserva y disponibilidad, cumplimiento manual, cambios de prioridad, revocación, cambio de zona, fallo durante asignación y replay.

El [ensayo de Chromium](../scripts/agenda-block-two-ui-review.cjs) usa las mismas variables y la red privada descritas para la demo del bloque 1. Requiere una demo nueva antes de cada ejecución, porque reserva, reprograma y cancela citas y registra una frecuencia. Guarda capturas y un resultado JSON en el directorio de evidencia. El wrapper imprime el identificador para limpiar exclusivamente el proyecto que creó.

La verificación local del Draft pasó las 13 pruebas HTTP/PostgreSQL de Agenda, 181 unitarias de backend, 116 pruebas de fundamentos de episodios y 127 pruebas de frontend. Lint concluyó con dos avisos previos de dependencias de efectos en `App.jsx`. Vite produjo el build con un aviso por tamaño de chunk. La suite general de integración es independiente de la ejecución focalizada.

El recorrido en Chromium pasó seis comprobaciones sin errores de página. La comprobación adicional de teclado verificó apertura, cierre y restitución del foco. [Serie en escritorio](evidence/agenda-bloque-2/serie-escritorio.png) · [Espera en escritorio](evidence/agenda-bloque-2/espera-escritorio.png) · [Espera en pantalla estrecha](evidence/agenda-bloque-2/espera-vertical.png) · [Frecuencia profesional](evidence/agenda-bloque-2/frecuencia-profesional.png) · [Frecuencia del paciente en móvil](evidence/agenda-bloque-2/frecuencia-paciente-vertical.png) · [Resultados](evidence/agenda-bloque-2/results.json)
