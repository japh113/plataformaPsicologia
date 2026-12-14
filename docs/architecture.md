# Arquitectura vigente de PsicoPanel

Estado operativo y corte de verificación en el [checkpoint](project-checkpoint.md). La admisión, la primera consulta, el directorio y la vinculación individual tienen fronteras de ensayo específicas.

[Producto](product/vision.md), [reglas](product/business-rules.md) y [decisiones](product/decisions.md) definen objetivos; esta página describe la implementación y sus límites. [GitHub Actions/CI](ci-implementation.md) está integrado y sus siete checks son obligatorios; sus resultados no acreditan capacidades clínicas pendientes.

## Aplicación implementada

| Capa | Implementación y responsabilidades |
| --- | --- |
| Web | React 19 + Vite 8, JavaScript/JSX y Tailwind. [App.jsx](../frontend/src/App.jsx) concentra sesión, carga de dominios y callbacks. [api/client.js](../frontend/src/api/client.js) usa fetch, Bearer JWT en localStorage y VITE_API_URL. Pantallas de login, dashboard, pacientes, expediente/notas, agenda y backoffice, junto con el directorio optativo y el recorrido individual ficticio. |
| API | Node/Express 4 en JavaScript ES modules. [app.js](../backend/src/app.js) monta /api/auth y /api/health, más patients/appointments/availability/reminders protegidos por authenticate y authorizeClinical. Cada módulo separa rutas/controlador/servicio y validación donde aplica. |
| Persistencia | PostgreSQL 17 en Docker de desarrollo, consultas parametrizadas con pg y transacciones explícitas en servicios. [db.js](../backend/src/config/db.js) resuelve configuración; no asumir que una base tiene todas las migraciones por arrancar API. |
| Operación local | [compose.yaml](../compose.yaml): frontend/API en loopback 5173/5000; DB sin puerto público en red internal, volumen persistente. Imágenes Node 24 con npm ci; montajes fuente de solo lectura y polling. No es arquitectura de producción. |

Las APIs por dominio están en [frontend/src/api](../frontend/src/api), y los mappers en [frontend/src/mappers](../frontend/src/mappers). La mayoría de notas y tareas vive en patients; no existen módulos activos separados notes/tasks.

## Autenticación y permisos actuales

[ADR-031](product/decisions.md#adr-031--consolidación-clínica-2a-y-admisión-en-dos-modalidades) y la [matriz de privacidad](patient-response-privacy.md#consolidación-2a--inventario-y-permisos-objetivo) fijan el alcance de admisión. Los módulos exclusivos bilateral/admission aplican 013–017 en sandbox y usan pools restringidos para el acuerdo, consentimiento y operaciones de admisión. Acuerdos y Admisiones cargan desde su navegación sin depender de la carga clínica legacy. La autorización ordinaria de episodios preparados permanece denegada.

[authMiddleware](../backend/src/middlewares/authMiddleware.js) verifica firma HS256, carga usuario vigente y comprueba estado y `session_version`. El rol efectivo viene de DB. Paciente con cuenta usa su `patientId`; profesional requiere cuenta activa y perfil aprobado para sesión ordinaria. D2 permite estado propio restringido para pendiente/rechazado/suspendido mediante clave, middleware y frontend separados. 002 conserva su revocación; 007 cubre las otras transiciones profesionales. Rehabilitar no revive JWT anteriores ni convierte una restringida en ordinaria. [Contrato D2](private-professional-management.md).

[auth.permissions.js](../backend/src/modules/auth/auth.permissions.js) distingue patient/psychologist y backoffice support/admin/superadmin. #7 deniega clínica ordinaria a los tres roles administrativos y restringe DTO/auditoría operativos. Admin/superadmin gestionan revisión autorizada; support lee operativa, no aprueba. No hay acceso maestro clínico ni emergencia implementada.

La autorización clínica legacy sigue siendo por paciente: `buildPatientAccessScope` admite `care_relationships.status=active` O `psychologist_patient_access`. Existen JOIN directos a acceso heredado en citas, disponibilidad y recordatorios. El ensayo de primera consulta aplica su autorización por episodio. La retirada del fallback necesita inventario y cobertura conjunta de sus consumidores legacy.

El [servicio auth](../backend/src/modules/auth/auth.service.js) mantiene login, recuperación y revisión profesional. Ambos registros públicos devuelven 202 uniforme sin sesión/ID para evitar enumeración de la tabla compartida; login posterior conserva JWT 002. Paciente exige DOB adulta global y teléfono internacional, sin entrevista/vínculo/acceso. Nombre propio y verificaciones residen en [identity.service](../backend/src/modules/auth/identity.service.js); [guía de contratos y autoridad de datos](patient-identity-verification.md).

AB-23 bloquea las cinco mutaciones legacy en servicio antes de DB. No existe ya un llamador de syncLegacyRelationshipAccess en esos servicios; los lectores/fallback y la atención existente se conservan. Edición profesional limita campos a riesgo/estado/contexto/motivo clínicos. La fecha de nacimiento global pertenece al flujo de identidad. `patient_intakes.birth_date` se conserva en el esquema histórico. Corrección posterior de DOB pendiente; contactos se cambian exclusivamente mediante el flujo C, no por edición genérica.

## Dominios y datos

| Dominio | Tablas/servicios existentes y límites |
| --- | --- |
| Identidad y cuentas | patients, users (patient_id único opcional), password_reset_tokens. Paciente conserva ID global. 004 añade patients.global_birth_date, contact_verification_state y contact_verification_challenges. Evidencia independiente por contacto, HMAC y cuotas compartidas PostgreSQL. 005 y servicio C añaden solicitudes/avisos privados, confirmación atómica y revocación total de sesiones; solo entrega simulada. |
| Profesional y vínculos | psychologist_profiles conserva aprobación de cuenta y datos legacy; care_relationships y psychologist_patient_access siguen como lectores legacy. 006 añade versiones/decisiones y preferencias privadas independientes. D2 implementa gestión privada y 007. El acuerdo y la admisión individual ficticios usan 013–017 en sandbox. El selector legacy sigue denegado antes de la consulta. El directorio y las solicitudes públicas individuales funcionan con configuración explícita de ensayo. |
| Expediente | `patient_tasks` y `patient_clinical_notes` conservan sus lectores por paciente. Riesgo y contexto legacy mantienen proyección profesional. La tabla histórica `patient_intakes` permanece en SQL sin lectores ni escritores de entrevista en el runtime. |
| Agenda | appointments, appointment_waitlist_entries; citas/recurrencias, cancelación conservadora, espera manual priorizada y retiro sin borrar. Reglas de 60 min/hora exacta y nota/cita en servicios y 001; no confundirlas con toda la concurrencia objetivo de etapa 2D. |
| Disponibilidad | psychologist_availability y bloques, excepciones y bloques por fecha, controles de cobertura de citas futuras. Lecturas operativas dependen de accesos legacy. |
| Auditoría | audit_logs y clinical_record_history (001). Proyección operativa limitada por #7; historia de filas no es mecanismo seguro para copiar secretos o mensajes nuevos. Recordatorios se calculan en reminders, sin proveedor externo implementado. |

Servicios: [patients](../backend/src/modules/patients/patients.service.js), [appointments](../backend/src/modules/appointments/appointments.service.js), [availability](../backend/src/modules/availability/availability.service.js), [reminders](../backend/src/modules/reminders/reminders.service.js). Cancelar citas conserva filas; notas requieren cita completada y no futura; no se permite borrar expediente/nota. Edición actual de notas conserva versiones; **adendas e inmutabilidad finalizada de RN-23 aún no están implementadas**.

Proyecciones de respuesta de expediente y tareas por actor: solo el psicólogo autorizado recibe contexto general, riesgo y objetivo de nota profesional. El paciente conserva tareas y referencias de seguimiento; las respuestas de escritura usan la misma proyección. [Contrato y evidencia del Issue #23](patient-response-privacy.md). La autorización legacy por paciente permanece intacta.

Cronología del paciente: `GET /api/patients/:id/follow-up` devuelve consultas completadas y tareas vinculadas solo por nota/cita del mismo paciente, con histórico sin vínculo aparte. Lector mínimo independiente, autorización legacy conservada y fechas civiles de la cita; el tablero y «Mi seguimiento» comparten grupos sin publicar notas profesionales. [Contrato y evidencia Issue #21](patient-follow-up.md).

Objetivos globales: #78 retiró su HTTP/DTO/UI. El reemplazo por episodio sigue pendiente. RN-72 sigue aprobado para futuros objetivos por episodio. Se conservan tareas y el objetivo narrativo de las notas; los resolutores estructurales y la política por episodio siguen denegadores. [Contrato y evidencia del Issue #22](objective-completion-authorization.md).

La elegibilidad adulta del registro B usa exclusivamente la referencia civil America/Mexico_City aprobada en su segunda revisión, independiente de la zona del host/cliente. No es una configuración global de zonas.

La política de día clínico aún usa America/Los_Angeles en partes de aplicación/001; etapa 2E sigue pendiente. No cambiar zona ni interpretar histórico por efecto de esta documentación.

En el hito 4.1 integrado para ensayo ficticio aislado, 025 evoluciona `consultation_appointments` con citas repetibles, referencia temporal y cancelaciones conservadas. Las mutaciones legacy de turnos y disponibilidad toman la guarda compartida antes de validar y leen con la misma conexión. El calendario combina ambos orígenes y cada uno conserva sus permisos. [Contrato de agenda individual](stage2a-identity-directory-intake.md#agenda-individual-por-episodio)

## SQL integrado y fundamentos no activados

[Schema](../backend/sql/schema.sql) es baseline legacy con transformaciones; [seed](../backend/sql/seed.sql) contiene demo y cambios de filas. No son upgrades seguros de bases existentes. Inicialización local Docker nueva ejecuta schema+seed y luego 001/002; db:schema agrega 001/002. [initialize-production.js](../backend/scripts/initialize-production.js) exige base vacía, sin seed, e instala schema/001/002. **Ninguno instala 003–028 automáticamente.**

| Migración integrada | Garantía implementada en SQL | Límite |
| --- | --- | --- |
| [001](../backend/sql/migrations/001_clinical_data_integrity.sql) | Conservación de registros, historial, integridad de nota/cita y restricciones históricas | No implementar adendas o consentimientos por implicación; no modificar el archivo. |
| [002](../backend/sql/migrations/002_auth_session_version.sql) | Revocación persistente JWT por session_version y estados | C reutiliza session_version para revocar todas las sesiones al confirmar contacto; no modifica 002. |
| [003](../backend/sql/migrations/003_clinical_episode_foundation.sql) | clinical_episodes independiente, active/paused/finalized, uno active/paused por paciente, identidad/terminalidad y referencias compuestas opcionales episode_id en citas/notas/tareas/espera | Backend actual escribe sin atribución; sin backfill histórico, nuevas rutas ni autorización por episodio. Tenerla integrada no acredita ejecución en entorno habitual. |
| [004](../backend/sql/migrations/004_patient_identity_verification.sql) | DOB global nullable, evidencia/desafíos privados, cuotas e invalidación por contacto | Solo B; sin backfill, acceso clínico nuevo o despliegue habitual. |
| [005](../backend/sql/migrations/005_secure_contact_changes.sql) | Solicitud privada cifrada, desafío por propósito, autorización por sesión, eventos mínimos y avisos durables; confirmación C revoca todas las sesiones | Integrada en #12; sin backfill ni despliegue habitual acreditado. |
| [006](../backend/sql/migrations/006_professional_directory_foundation.sql) | Persistencia profesional privada, snapshots, decisiones y preferencias | D1/#17 integrado; instalación habitual sin acreditar. |
| [007](../backend/sql/migrations/007_private_professional_management.sql) | Gestión privada D2, revocación restringida, preferencias y reservas fotográficas | D2/#18 integrado; no publica perfiles ni acredita instalación habitual. |
| [008](../backend/sql/migrations/008_episode_participants_foundation.sql) | Cabecera individual/pareja, CEP con privilegio mínimo, creador independiente, FK/autoría individual, prepared sin fechas e historia por episodio | Sin activación, permisos nuevos ni despliegue; solo destino vacío aislado. [Evidencia](episode-participants-validation.md). |
| [010](../backend/sql/migrations/010_private_note_origins.sql) | Procedencia privada v1 de notas nuevas, creador restringido y verificador diferido independiente, constancia/FK inmutables y bloqueo de escritores legacy sobre acreditadas | SQL interno integrado en #52. La autorización, la edición privada y la audiencia tienen sus propios contratos. [Contrato](private-note-origins.md). |
| [009](../backend/sql/migrations/009_minimal_account_lock.sql) | 2A-SEC: lock de cuenta encapsulado, propietario NOLOGIN y lector LOGIN explícito sin UPDATE de users; catálogo/ACL/roles verificados | Solo destino vacío aislado; sin permisos clínicos, endpoints ni configuración del pool habitual. [Contrato y evidencia](private-note-read-eligibility.md#2a-sec--revocaciones-con-privilegios-mínimos). |

Los contratos de [reconocimiento 011](private-note-origin-resolver.md), [admisión bcrypt 012](contact-bcrypt-admission-design.md), [vinculación y admisión 013–017](stage2a-identity-directory-intake.md#invitaciones-bilaterales-seguras--contrato-del-primer-incremento), [primera consulta 018/019](stage2a-identity-directory-intake.md#primera-consulta-individual-ficticia-por-episodio), [recorrido 020–022](stage2a-identity-directory-intake.md#diseño-propuesto-del-recorrido-unificado-de-atención), [acreditación 023](private-professional-management.md#acreditación-manual-e-incorporación-restringida) y [solicitudes 024](stage2a-identity-directory-intake.md#solicitudes-públicas-individuales-en-el-ensayo) describen los límites de las sucesoras.

SQL 026 y 027 están integrados para destinos ficticios aislados. Aplican el [contrato de documentación activa](stage2a-identity-directory-intake.md#expediente-activo-de-sesión-por-episodio) y el [contrato de Agenda](stage2a-identity-directory-intake.md#consolidación-de-agenda--bloque-1). El Draft SQL 028 comparte esa base y agrega series, espera por turno y frecuencia. [Contrato del Draft](stage2a-identity-directory-intake.md#consolidación-de-agenda--bloque-2)

[Runner](../backend/scripts/episode-migration.js) y [CLI](../backend/scripts/migrate.js) reconocen el historial 001–028 del Draft y admiten destinos explícitos 003–028; conservan destino, checksums históricos, ledger, lock, transacción y huella de la última versión. No admiten downgrade ni adopción de estructuras no registradas. La vista D1 se verifica también sobre 007 con requisito TEMP. Procedimiento histórico en [fundamentos 003](clinical-episodes-foundation.md); [contrato D2](private-professional-management.md).

## Persistencia D1 integrada y gestión privada D2

[Contrato 006](professional-persistence.md): perfiles bajo demanda, reservas UUID inmutables, catálogo controlado, versiones/decisiones/validez separadas y fotografías solo metadatos. D1 se integró mediante #17. D2 agrega servicios privados, sesiones restringidas, revisión exacta y procesamiento real de fotografías, con 007 sucesora y sin reescribir 006. [Contrato D2](private-professional-management.md), [evidencia propia](private-professional-validation.md). La [acreditación manual](private-professional-management.md#acreditación-manual-e-incorporación-restringida) y el [directorio optativo D3](identity-directory-delivery-plan.md#implementación-d3-y-demo-del-directorio) tienen configuración explícita de ensayo.

## Límites de B/C y diseño pendiente

**ADR-030, contrato de producto:** [episodios paralelos y pareja](parallel-couple-episodes.md) permiten varios tratamientos por paciente, con un responsable por episodio y participantes explícitos (uno individual, dos pareja). Vinculación independiente no deriva otro tratamiento; derivar uno cierra origen/abre destino sin reasignar historia y deja los demás intactos. Pareja exige confirmación expresa de ambos pacientes; confidencialidad detallada pendiente. El índice `clinical_episodes_one_current_patient_idx` y `patient_id` singular de 003 son incompatibles con ese dominio futuro; se conservan donde no esté instalada 008. Esta rama evoluciona la composición y FK en destinos vacíos aislados, con prepared como única posibilidad; concurrencia clínica y permisos por episodio/participante/alcance siguen pendientes. No basta quitar el índice: lectores por paciente/fallback no aíslan episodios. La representación mínima de 008 está implementada sin activar funciones clínicas ni inferir participantes legacy. 2A aporta fundamentos/privacidad/entrevista propia; 2B flujos delimitados conservando resumen y consentimiento vigentes. AB-23 y ADR-029/RN-59–61 no se debilitan.

[Plan A/B/C/D](identity-directory-delivery-plan.md): A/B/C/D1/D2 y D3 cuentan con sus contratos de ensayo. El [diseño 2A](stage2a-identity-directory-intake.md) distingue contratos integrados y propuestas. La primera consulta exige en backend/DB la entrevista validada conforme a ADR-029/RN-59–61. Se conservan las relaciones legacy.

Quedan pendientes las demás vías de vinculación, los permisos y la activación clínica ordinarios por episodio, derivaciones, adendas, consentimientos de antecedentes, recuperación excepcional y política de menores. No tratar una cuenta verificada o un perfil público como vínculo asistencial. No afirmar que los límites actuales por paciente ya aíslan episodios.

## Propuesta técnica posterior a #44

**Antecedente documental #45**, corte `main` `8cb08bb82116acec94f7b86fbed6f288cb2f35fb` del 30 de octubre de 2026: [fundamentos propuestos](clinical-episodes-foundation.md#propuesta-técnica-2a--participantes-pertenencia-y-autoría) concretan una sucesora futura de 007 con composición inmutable, tabla de pertenencia, autoría y FK de recursos individuales, historia de cabecera y contenedores internos sin activación. [Autor/sujeto/audiencia y corte legacy](patient-response-privacy.md#vinculación-técnica-propuesta-de-autor-sujeto-y-audiencia) precisan la frontera posterior; [roadmap](product/roadmap.md#incremento-propuesto-de-fundamentos-tras-44) delimita un primer PR pequeño y las dependencias. En aquel corte eran propuestas técnicas sin tablas/estado prepared implementados, sin resolver pausados AB-37 ni conceder clínica. La arquitectura vigente descrita arriba permanece por paciente. No inferir instalación, datos migrados o despliegue de esta especificación.

## Evolución incremental y medición

[App.jsx](../frontend/src/App.jsx) y las pantallas grandes concentran presentación, navegación, sesión y lógica de varios dominios. La propiedad de datos y los refrescos se reparten entre distintas superficies. La evolución aprobada separa gradualmente esas responsabilidades y reutiliza hooks, servicios y patrones cuando haya consumidores concretos. Cada cambio conserva las barreras de sesión, autorización y revocación. La longitud de los archivos mide tamaño de código. El rendimiento se evalúa midiendo solicitudes, carga, renderizados y consultas.

Durante [#90](https://github.com/japh113/plataformaPsicologia/pull/90), CARE04 falló con HTTP 429. El diagnóstico histórico comunicó **39 lecturas del contexto clínico en menos de 24 segundos** durante recargas por eventos de foco. El conteo corresponde a aquel diagnóstico y no se volvió a medir en esta consolidación. El [correctivo integrado](https://github.com/japh113/plataformaPsicologia/commit/4a66af1e10cc772fb032c4c2e2805c97f835794a) limita el refresco por foco a un intervalo de cuatro segundos y agrega una regresión CARE04. El resultado posterior al merge figura en el [checkpoint](project-checkpoint.md#estado-y-uso).

El historial de #90 registró un aviso de Vite sobre tamaño del bundle principal y avisos de ESLint sobre dependencias de hooks. Son señales observadas en el build y el lint. El impacto sobre navegación, carga y renderizado requiere medición antes de optimizaciones amplias.

## Pruebas, documentación y dirección futura

Existen unitarias Node y suites HTTP/PostgreSQL en [backend/test](../backend/test); frontend tiene `npm test`, lint y build. [Desarrollo](development.md) centraliza herramientas y destinos aislados; los ensayos requieren alcance autorizado. B/C conservan evidencia histórica de pruebas/demo en recursos UUID nuevos. El wrapper actual no ejecuta `frontend npm test` ni automatiza por sí solo las revisiones Chromium; [CI integrada](ci-implementation.md) cubre por separado esas brechas.

Dirección futura: React Native/Expo, Node/TypeScript/Express, PostgreSQL, alojamiento Railway/Render, auth propia y Expo Notifications; R2 para archivos y Resend para emails son referencias futuras, **no proveedores contratados o autorizados para B/C/D**. Google Calendar/WhatsApp también son futuros. Mantener lógica en servicios y contratos reutilizables; migrar stack o incorporar estos servicios requiere alcance y autorización propios.

El [incremento 008 de esta rama](clinical-episodes-foundation.md#implementación-del-incremento-008--sin-activación) sucede a ese antecedente: modelo estructural probado, sin activar clínica ni cambiar la autorización legacy descrita arriba; instalación habitual/despliegue pendientes.
