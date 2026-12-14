# Registro de decisiones de producto y arquitectura

Estado de integración en el [checkpoint](../project-checkpoint.md).

Antecedente de consolidación clínica documental del 28 de octubre de 2026: base verificada `main` `021c12e2481a3a2c4f74b65a37e468c28634bc92`. [Evidencia anonimizada](../couple-clinical-evidence.md); producto aprobado, implementación y revisión jurídica pendientes. Esta actualización solo modifica Markdown.

Antecedente documental de ADR-030: main `fcabf5245d889f700804ec6d1b9f48043fd30fc0`, merge de [D2 / #18](https://github.com/japh113/plataformaPsicologia/pull/18). D1/D2 integrados, sin despliegue habitual acreditado; D3 y nuevas vinculaciones pendientes. Este encargo solo formaliza [episodios paralelos y pareja](../parallel-couple-episodes.md) como producto aprobado, con implementación pendiente; no activa capacidades clínicas ni modifica D2.

Base histórica de la auditoría A: `0077f46`, merge #9, el 18 de octubre de 2026; #7 y #8 ya integrados. La actualización de estado posterior a #12 no acredita ejecución de 003–005 en la base habitual ni autorización clínica por episodio.

A documental se integró en #10 (0f2ebba); B en #11 (5e549f5), incluida la deshabilitación global AB-23 y 004; C en #12 (543442e), con contactos seguros y 005. [Guía B](../patient-identity-verification.md), [contrato C](../contact-changes.md) y [evidencia histórica final C](../contact-change-deadline-validation.md). D1/D2 se integraron después en #17/#18. El checkpoint recoge la integración posterior de D3 y las vías de vinculación de ensayo.

El diseño completo de 2A conserva propuestas fuera de B. El usuario confirmó para B nombre editable y DOB histórica desconocida sin alta/corrección posterior; también email verificado como requisito para solicitar SMS, con cuotas por cuenta/destino y limitación residual de abuso multicuenta.

## Estados y uso del registro

**Consolidación 2A del 29 de octubre de 2026:** base `main` `e15610289614c4e8eee03ac4fca875810d1439a3`, con [PR #43 integrado](https://github.com/japh113/plataformaPsicologia/pull/43). [ADR-031](#adr-031--consolidación-clínica-2a-y-admisión-en-dos-modalidades) registra la fuente, precedencia y catálogo clínico D01–D20; D21 no fue aprobada. Los cortes anteriores conservan su valor histórico. Este encargo solo modifica documentación.

- **APROBADA:** decisión de producto o secuencia de trabajo expresamente acordada. No significa implementada.
- **PROPUESTA:** alternativa técnica para discutir y especificar; no autoriza código, SQL ni despliegue.
- **ABIERTA:** pregunta sin resolución aprobada, con etapa en la que debe cerrarse.
- **NO APROBADA:** acción o comportamiento sin autorización para este alcance; no debe incorporarse como requisito acordado.
- **LEGAL A VALIDAR:** consideración o hipótesis para revisión jurídica; no conclusión de cumplimiento.

Cada encargo futuro debe citar estos IDs y cerrar solo las decisiones necesarias para su etapa. Una propuesta pasa a aprobada únicamente con acuerdo explícito registrado en una modificación posterior, explicando consecuencias y criterios; no por aparecer en un PR documental.

Como antecedente de #5/#9, se actualizaron ADR-002/003/005/010/011, conservando IDs: resumen obligatorio solo en derivación profesional, archivo completo de episodios propios con adendas, estados del episodio y visión del paciente sustituyen sus formulaciones de #5. ADR-012–ADR-018 registran las nuevas decisiones de dominio; RN-01–RN-58 en [business-rules.md](business-rules.md) son sus reglas verificables. ADR-019 añade el requisito transversal de demos reproducibles a los criterios de aceptación del roadmap. ADR-006/009 fueron aprobados técnicamente para los fundamentos integrados en #8, con el alcance aditivo descrito abajo; ADR-007/008 siguen siendo propuestas para sus flujos.

## ADR-001 — Consultorios independientes y red sin acceso implícito

**Estado: APROBADA.**

**Contexto:** PsicoPanel sirve a psicólogos independientes con consultorios propios. La visión futura incluye directorio y derivación estatal/nacional.

**Decisión:** no modelar el producto como clínica con pacientes compartidos. La pertenencia a la red nunca concede acceso al expediente. Mantener separación entre backoffice y operación clínica.

**Consecuencia:** permisos ordinarios se justifican por relación asistencial, archivo de episodios propios o autorización expresa; no por membresía. La red avanzada sigue en etapa 6; el directorio básico para vinculación inicial se incorpora a 2A por ADR-020. #7 corrigió los permisos globales de backoffice frente a RN-27/ADR-017; no existe una política de emergencia implícita.

## ADR-002 — Responsabilidad vigente única y ciclo de episodios

**Estado: APROBADA.**

**Sustitución parcial por ADR-030 (20 de octubre de 2026):** el texto siguiente conserva la decisión histórica. Su exclusividad global por paciente deja de ser política vigente; ahora hay un responsable por episodio y tratamientos paralelos. El ciclo individual y la conservación histórica permanecen; el ciclo de pareja se precisa en ADR-030/RN-71; sus transiciones siguen pendientes (AB-28/29). No interpretar «reanudar requiere ambos» como resolución del ciclo de pareja: en el acuerdo individual son paciente y profesional.

**Decisión:** como máximo un responsable vigente por paciente; episodios `activo` y `pausado` cuentan para exclusividad. Reanudar pausa conserva episodio; tras `finalizado` se abre otro, incluido A→B→A. No sobrescribir episodios ni reatribuir citas/notas. Cualquiera puede iniciar pausa o finalizar unilateralmente con confirmación/motivo apropiado y aviso al otro, resolviendo citas futuras antes sin borrado. Reanudar requiere ambos; pausa impide citas nuevas y permite finalizar. El paciente puede quedar sin responsable (RN-02/03/21).

**Consecuencia:** responsabilidad actual no habilita gestión de episodios cerrados ni antecedentes ajenos. Archivo y adendas propias se rigen por ADR-005/013; alta inicial por ADR-012. Índice y estados técnicos de los fundamentos están aprobados en ADR-006; las transacciones funcionales siguen en ADR-008 y AB-14/15. No interpretar la pausa como vacante para otro responsable.

## ADR-003 — Derivación profesional con resumen y cambio directo

**Estado: APROBADA.**

**Alcance precisado por ADR-030:** ambas vías se aplican al tratamiento objeto del cambio. Abrir otro tratamiento independiente no es derivación. Pareja requiere confirmación expresa de ambos pacientes y mantiene los demás requisitos de la vía; privacidad ordinaria aprobada y diseño de confidencialidad pendiente (AB-30/31).

**Decisión:** dos vías (RN-04–RN-07/18/19):

- **Profesional A→B:** A inicia, paciente acepta cambio, B acepta. A redacta resumen clínico obligatorio; paciente revisa, puede rechazar contenido con motivos y pedir revisiones a A hasta aprobar la versión exacta. Solo esa versión se comunica a B y sin ella no se completa esta vía. A no está obligado a escribir información clínicamente falsa y se conservan borradores/versiones. B conoce identidad del remitente A y datos mínimos, sin notas antes de aprobación pertinente.
- **Directa del paciente:** identidad verificada y aceptación de B, sin consentimiento ni bloqueo de A y sin resumen obligatorio de A. No comparte historial automáticamente. B solo ve los datos básicos proporcionados por el paciente; no divulgar innecesariamente identidad de A. Al completarse A recibe aviso sin conocer nuevo contenido clínico.

En ambas se conserva una sola solicitud pendiente de cambio por paciente, cancelable. La solicitud identifica el tratamiento que se deriva; A sigue responsable de su episodio de origen hasta el cambio atómico, sin afectar otros tratamientos. El cupo no impone exclusividad clínica ni obliga a derivar para abrir atención independiente; su aplicación conjunta necesita diseño, sin ampliarlo por inferencia. Autorizar cambio, aprobar resumen y autorizar antecedentes adicionales son decisiones separadas: negar los adicionales no bloquea derivación con resumen aprobado. Resumen obligatorio no equivale a historial ilimitado.

**Consecuencia:** solicitud o aceptación parcial no habilitan expediente. No hay asignación administrativa que sustituya acuerdos. Cancelabilidad y solicitud pendiente única están aprobadas; estados API, orden detallado, caducidad, errores y mecanismo de concurrencia quedan abiertos. Agenda al completar: ADR-014. La frase previa «sin historial obligatorio» se limita ahora a antecedentes adicionales; no elimina el resumen de la vía profesional.

## ADR-004 — Alcance de antecedentes, evidencia y revocación

**Estado: APROBADA.**

**Decisión:** en transferencia ordinaria el origen propone qué compartir; el paciente autoriza expresamente su alcance y no se comunica más. El destinatario no adquiere autoría ni edición sobre notas recibidas. El consentimiento se admite digital por cuenta autenticada del paciente o presencial por documento firmado con identidad/evidencia verificadas y registradas. Cargar un documento o marcar una casilla del profesional no constituye por sí solo consentimiento verificado. Debe poder revocarse para restringir accesos futuros, conservando auditoría.

**Consecuencia:** diseñar autorización separada de responsabilidad y recepción de evidencia, distinguiendo el resumen obligatorio de ADR-003 de antecedentes opcionales. Tener cuenta digital obligatoria no elimina el consentimiento presencial verificado. No prometer retirar conocimiento ya comunicado. Metodología presencial exacta, duración, categorías/registros y representación técnica siguen abiertas o propuestas en ADR-007.

## ADR-005 — Archivo completo de episodios propios, no herencia e integridad

**Estado: APROBADA.**

**Decisión:** el psicólogo histórico conserva lectura archivada del **expediente clínico completo de sus propios episodios**, incluyendo notas, citas, entrevista, evaluación de riesgo, tareas, objetivos y contexto. No puede gestionar al paciente ni ver episodios ajenos; única escritura histórica: adendas a notas propias (ADR-013). Sustituye expresamente el límite a notas de #5 (RN-10/12). Antecedentes ajenos requieren autorización expresa; los consentimientos no se heredan en A→B→C. No borrar ni reescribir expedientes, autoría o citas históricas.

**Consecuencia:** archivo de episodio no es vínculo vigente ni expediente global. En A→B→A, A conserva archivo completo del primero, abre otro y no obtiene notas de B automáticamente. A→B no permite a B divulgar notas de A a C con ese mismo permiso; debe especificarse una nueva autorización aplicable. El archivo propio no amplía permisos sobre contenido ajeno recibido con alcance limitado/revocable.

La migración [001_clinical_data_integrity.sql](../../backend/sql/migrations/001_clinical_data_integrity.sql) protege histórico y registros; [002_auth_session_version.sql](../../backend/sql/migrations/002_auth_session_version.sql) versiona y revoca JWT. No modificarlas ni debilitarlas. La edición versionada descrita en [clinical-data-integrity.md](../clinical-data-integrity.md) es contexto previo; el objetivo aprobado para notas finalizadas es adenda sin sobrescritura (ADR-013).

## ADR-006 — Episodios independientes y atribución opcional

**Estado: APROBADA para los fundamentos técnicos del PR posterior a #7. Etapa: 2A, entrega parcial.**

**Contrato histórico implementado en 003, conservado:** ADR-030 sustituye la exclusividad global como producto y añade pareja; no modifica este SQL ni sus garantías. El modelo de un paciente por fila y el índice descritos abajo requieren evolución sucesora antes de habilitar el nuevo dominio. Identidad inmutable, autoría, terminalidad y ausencia de backfill siguen vigentes.

**Decisión técnica confirmada por el usuario:** crear `clinical_episodes` independiente de `care_relationships`; conservar `patients.id` como identidad global estable. El episodio referencia paciente y psicólogo, sin referencia permanente obligatoria a la cuenta del paciente: la asociación de cuenta se resuelve en el modelo de identidad y puede cambiar en una recuperación excepcional sin reescribir historia clínica.

Estados técnicos `active`, `paused`, `finalized`; índice único parcial por paciente para activos Y pausados. Identidad del episodio inmutable, finalización terminal y conservación sin DELETE/TRUNCATE. Regresar tras finalización crea otro ID, incluso A→B→A. Referencia compuesta al rol profesional impide atribuir episodios a usuarios no psicólogos sin impedir suspensión de la cuenta.

Añadir `episode_id` opcional a citas, notas, tareas/objetivos y espera. Claves compuestas validadas garantizan paciente/episodio y nota/cita/tarea consistentes; una nota atribuida exige autor conocido del episodio. Las claves internas generadas comparan también ausencia de episodio: una referencia nullable no puede dejar cita/nota o nota/tarea con atribución parcial. La atribución existente no se elimina ni cambia de episodio.

**Consecuencias y límites:** reemplaza la propuesta anterior de reutilizar `care_relationships` como episodios y de usar `care_relationship_id`. No se crean episodios desde relaciones legacy ni se atribuye histórico al psicólogo actual, incluso si su vínculo está activo. Citas/notas/autoría originales permanecen intactas. El backend actual continúa operando con atribución nula; la nueva tabla todavía no es fuente de autorización. No se retira el fallback `psychologist_patient_access` ni se activan permisos, endpoints o flujos nuevos.

Clasificación restante de datos globales/clínicos, entrevista/riesgo, estructura de borradores/adendas, identidad excepcional y sustitución coordinada de lectores/escritores siguen pendientes. La activación de atribución y permisos necesita otro PR; no atribuir desde escritores externos mientras el backend actual no pueda propagar el episodio. Véase el contrato SQL y operativo en [clinical-episodes-foundation.md](../clinical-episodes-foundation.md).

## ADR-007 — Estructuras de derivación y autorización de alcance fijo

**Estado: PROPUESTA; no aprobada para código. Etapas: 2B/2C.**

**Propuesta:** evaluar estructuras llamadas `patient_referrals`, `referral_events`, `clinical_disclosures`, `clinical_disclosure_items`, `patient_consent_events` y `clinical_history_grants`, además de evidencia digital/presencial. **Son nombres candidatos, no tablas ni rutas existentes.** Separar las dos vías de cambio, acuerdos, versiones/aprobación exacta del resumen, propuesta de antecedentes, evidencia verificada, permiso y revocación.

Cada autorización identificaría destinatario y alcance fijo de registros/versiones; no abarcaría notas futuras implícitas. Aprobar versión exacta del resumen y exigir nueva autorización para adendas posteriores ya son requisitos, no propuestas. Evaluar manifiesto de referencias/versiones frente a snapshots evitando duplicación y exposición de contenido posterior; limitar acceso a evidencia e historial de versiones.

**Pendiente de aprobación:** esquema, estados técnicos, contenido de historial, selección por categorías/registros, exposición de versiones, duración, momento de activación, revocación concurrente y metodología de evidencia. No codificar el esquema candidato como si estuviera decidido.

## ADR-008 — Finalización transaccional y coordinación con escrituras

**Estado: PROPUESTA; no aprobada para código. Etapas: 2A/2B, ampliación en 2C/2D.**

**Precisión ADR-030:** el cambio cierra el episodio de origen y abre otro para el destino del tratamiento; continuidad lógica no permite cambiar `psychologist_user_id` en el original. El bloqueo por paciente siguiente es un candidato histórico que debe revisarse para participantes y concurrencia; no impone exclusividad global ni afecta otros episodios.

**Propuesta:** completar cambio mediante transacción con bloqueo por paciente y revalidación de condiciones según vía (resumen aprobado en profesional; sin acuerdo de A en directa), responsabilidad vigente, solicitud única, cancelación confirmada de futuras y permisos. Cerrar episodio anterior y abrir el nuevo de forma indivisible es requisito aprobado; este mecanismo aún no. Coordinar con **todas** las escrituras clínicas/operativas, pausa, cierre y suspensión; validar fuera y escribir después no basta.

**Consecuencia esperada:** una solicitud antigua, un cambio administrativo de vínculo o una nota/cita concurrente no deben reabrir permisos ni escribir en el episodio equivocado. También debe definirse cómo las lecturas y divulgaciones concurrentes respetan revocación.

**Pendiente de aprobación:** locks, orden, idempotencia, reintentos/errores y protocolo exacto de agenda/espera. Ya están aprobados solicitud pendiente única/cancelable y cancelación confirmada de futuras al cambiar. No trasladar automáticamente citas, espera, entrevista ni riesgo; no inventar atribución incierta.

## ADR-009 — Migración 003 aditiva y ejecución explícita comprobable

**Estado: APROBADA para implementar y probar en destinos nuevos desechables; no autoriza ejecutarla en la base habitual. Etapa: 2A, fundamentos.**

**Decisión:** `003_clinical_episode_foundation.sql` implementa ADR-006 de forma aditiva, sin modificar 001/002, schema, seed o registros originales. No hace backfill, atribución, conciliación ni corrección automática. Las relaciones legacy inconsistentes bloquean las nuevas claves; vínculos múltiples o autoría desconocida solo se diagnostican y nunca eligen un dueño.

Ejecución exclusivamente explícita: URL y nombre de base confirmados, transacción, lock compartido con inicialización, prerrequisitos verificables de 001/002, SHA-256 de archivos, registro de versiones y huella de catálogo. Reaplicar verifica y no repite DDL. Versiones/checksums incompatibles, deriva o 003 no registrada se rechazan; no hay opción de forzado. 001/002 se adoptan como prerrequisitos estructuralmente comprobados, sin ejecutarlas ni afirmar evidencia histórica de sus archivos. Diagnóstico independiente en transacción de solo lectura, con conteos y sin candidatos de atribución.

**Evidencia requerida:** PostgreSQL aislado creado por las pruebas; instalación vacía y sintética poblada, conservación de todas las filas/autoría, reaplicación, deriva/versiones, exclusividad y concurrencia, relaciones compuestas con NULL, regresión 001/002 y backend, rollback transaccional ante fallo DDL. Demo ficticia reproducible conforme ADR-019, limitada a fundamentos SQL y permisos actuales; no anticipar UI o autorización por episodios.

**Rollout futuro:** ventana sin escritores, respaldo restaurable, ensayo autorizado y estimación de bloqueos/espacio por columnas generadas e índices. Las instalaciones nuevas aplicarán 003 explícitamente después de inicializar 001/002; no se incorpora al arranque habitual. En bases existentes nunca ejecutar schema/seed o normalizadores. Recuperación sin borrar historia ni restaurar cascadas. El protocolo funcional de cambio/pausa/cierre y la segmentación de acceso necesitan diseño y entrega posteriores.

**Antecedente del encargo #8, ya integrado:** crear rama desde main con #7 integrado, implementar, probar y abrir PR hacia main sin merge. La evidencia integrada está en [clinical-episodes-validation.md](../clinical-episodes-validation.md). No describe operaciones autorizadas por el presente PR documental. No consultar ni migrar expedientes reales, ni tocar base habitual o volúmenes existentes. Procedimiento, demo y límites: [clinical-episodes-foundation.md](../clinical-episodes-foundation.md). No cierra toda 2A ni implementa 2B/2C.

## ADR-010 — Secuencia de trabajo y UI mínima

**Estado: APROBADA para la secuencia; mecanismos de implementación sujetos a sus ADR.**

**Decisión:** 0 Docker y 1 integridad/autenticación/dependencias de producción completadas para su alcance; 2A modelo/permisos/episodios/datos globales y clínicos/identidad, directorio básico y vinculación inicial, con fundamentos 003 integrados y evolución/rollout pendientes; 2B derivación con resumen revisable, cambio directo, pausas/cierre; 2C historial adicional opcional, consentimiento y revocación; 2D concurrencia de agenda; 2E zonas horarias; 3 pruebas/confiabilidad; 4 experiencia/refactor; 5 producción; 6 red. Riesgos del audit de desarrollo, hardening y respaldo pendientes. Suspensión, agenda, privacidad y notas/adendas atraviesan etapas: planificar estructura/permisos desde 2A y repartir entregas sin sobrecargar un PR.

**Consecuencia:** cada etapa incluye sus pruebas; 3 no es el inicio de toda validación. La UI mínima de aceptación, autorización digital/presencial y revocación se entrega en 2B/2C, sin esperar a 4. Los entregables y criterios por etapa están en [roadmap.md](roadmap.md). La planificación puede usar ChatGPT, implementación autorizada Codex local y auditoría Work cuando aporte valor; no se impone usar las tres herramientas.

### Diseño aprobado de navegación e identidad visual

El propietario aprobó «Mis pacientes» como entrada principal del psicólogo, con «Invitaciones» dentro de ese recorrido y «Agenda» independiente. «Mi atención» es la entrada del paciente. La navegación es simplificada y contextual. Se conserva el logotipo original de PsicoPanel, con el símbolo de destellos y el nombre en dos tonos, y se mantiene un lenguaje visual común entre pantallas, roles y dispositivos. El símbolo circular de los mockups servía de referencia ilustrativa.

Todo ajuste visual se justifica y documenta en su PR. Los cambios significativos se notifican antes de implementarse y cualquier desviación de la dirección aprobada requiere autorización del propietario. Los ajustes menores que respetan el diseño vigente se resuelven dentro del encargo autorizado.

El [Draft #84](https://github.com/japh113/plataformaPsicologia/pull/84) implementa el primer alcance ficticio de [navegación y vinculación](../stage2a-identity-directory-intake.md#mis-pacientes-y-mi-atención--proyección-bilateral-020). La ficha clínica unificada por paciente queda pendiente de un incremento propio.

## ADR-011 — Derechos del paciente y marco jurídico inicial

**Estado: APROBADA como separación de producto; LEGAL A VALIDAR en alcance normativo y responsabilidades.**

**Decisión de producto:** paciente ve citas, tareas, objetivos compartidos y resúmenes para él, con lectura histórica de sus actividades; notas profesionales no visibles automáticamente (RN-24). Solicitar acceso clínico y otros derechos ARCO sigue procedimiento separado de divulgación en derivación, sin bloqueo arbitrario ni veto absoluto del origen. El procedimiento exacto sigue abierto, sin limitar derechos por la UI.

**Consideraciones por validar:** México es referencia inicial. Como hipótesis de análisis, el independiente suele actuar como responsable respecto de su consulta y el proveedor como encargado según sus operaciones reales; deben revisarse sus tratamientos efectivos antes de concluir roles. No afirmar que todas las transferencias médicas exigen consentimiento en cualquier circunstancia: pueden existir excepciones. Revisar procedimientos, conservación, evidencia y emergencias con asesoría competente. Estos documentos no declaran cumplimiento ni crean una excepción operativa automática.

## ADR-012 — Identidad global, cuenta obligatoria y básicos del paciente

**Estado: APROBADA. Etapas: 2A/2B. Reglas: RN-15–RN-17/29/34/40.**

**Decisión:** identidad global única sin búsqueda que revele pacientes de otro consultorio; prevenir duplicados sin unión automática por coincidencias. Todos los pacientes y psicólogos tienen cuenta digital obligatoria. Paciente puede registrarse independientemente sin psicólogo; el registro por sí solo no crea episodio ni concede acceso clínico. Psicólogo también puede invitar a un paciente conocido, aunque este aún no tenga cuenta. Responsable del nuevo episodio solo después de verificación y confirmaciones según vía (ADR-021/030). ADR-030 sustituye «si hay episodio vigente, usar cambio»: un tratamiento nuevo independiente no exige derivación, aunque existan otros activos o pausados. Verificar correo y teléfono al activar y adicionalmente en duplicados/recuperación; no imponer universalmente CURP/documento oficial. Contactos verificados no prueban identidad física única.

El paciente administra nombre, contactos y fecha de nacimiento globales; el psicólogo solicita corrección, no cambia identidad. Básicos acompañan al paciente tras cambio confirmado; clínicos por episodio.

**AB-13 — Identidad y recuperación: decisión de producto APROBADA.** Verificación de correo y teléfono en el flujo normal; nunca fusionar identidades automáticamente por coincidencia de contactos. Los casos excepcionales requieren revisión por personal autorizado de soporte, limitada a datos no clínicos y auditada, con evidencia adicional cuando sea necesaria. No revelar relaciones entre pacientes y otros consultorios. **Pendiente de diseño técnico:** métodos concretos de verificación excepcional, evidencia y controles de recuperación. Este acuerdo no autoriza implementar esos flujos en el primer PR de permisos de 2A. El resto de campos y almacenamiento sigue en AB-02/14.

## ADR-013 — Nota finalizada inmutable y adendas propias

**Estado: APROBADA. Planificar en 2A; entrega transversal y consentimiento en 2C. Regla: RN-23.**

**Decisión:** borradores editables; finalizar nota la vuelve inmutable. Corregir mediante adendas vinculadas con autor, fecha y motivo, sin sobrescribir original. Autor puede añadirlas solo a notas propias aun con episodio cerrado, como excepción a lectura histórica. Receptor de nota autorizada no ve adendas posteriores sin NUEVA autorización expresa del paciente. No confundir preservar versiones con permitir sobrescribir una nota finalizada.

**Abierto:** estructura, contratos y reparto en PR posteriores; conservar 001/002 y reglas cita completada/no futura sin alterarlas aquí.

## ADR-014 — Agenda y comunicación al cambiar

**Estado: APROBADA. Etapas: 2A/2B, concurrencia en 2D. Reglas: RN-18–RN-20.**

**Decisión:** notificar a A al completar cualquier cambio. Mostrar al paciente futuras citas con A y exigir confirmación de cancelación; cancelarlas consistentemente con el cambio atómico, conservar histórico, sin reprogramar con B. Datos visibles según vía en ADR-003. Resolver agenda también antes de pausa/cierre; procedimiento de espera, recurrencias y conflictos sigue AB-09/15.

**Delimitación ADR-030:** futuras citas del tratamiento objeto del cambio, sin cancelar las de otros episodios aunque coincida el profesional. Pausa/cierre se delimitan al episodio; no se resuelven desacuerdos de pareja aquí ni se trasladan registros históricos.

## ADR-015 — Suspensión sin cierre automático

**Estado: APROBADA. Etapas: 2A/2B y agenda 2D. Regla: RN-22.**

**Decisión:** JWT del suspendido inválido y no crear nuevas citas. Pacientes pueden cambiar directamente sin su autorización. No auto-finalizar episodios. Futuras citas se marcan pendientes de resolución y se avisa sin motivo privado, sin cancelarlas automáticamente. Rehabilitación no restaura vínculos ya cambiados ni reactiva citas canceladas. **Abierto:** representación y procedimiento exacto de pendientes de resolución (AB-16); no afirmar que ese estado técnico ya existe.

## ADR-016 — Datos clínicos propios de cada episodio

**Estado: APROBADA. Etapas: 2A/2B. Reglas: RN-25/26.**

**Decisión:** entrevista inicial, riesgo, tareas y objetivos por episodio. Riesgo inicial NO EVALUADO, nunca sin riesgo por defecto. Antecedente autorizado no sustituye entrevista ni evaluación propias. Al cerrar, pendientes quedan no completados por cierre; paciente conserva lectura histórica de actividades.

**AB-02 — Entrevista clínica: decisión de producto APROBADA.** Una entrevista independiente por episodio. Las respuestas del paciente están separadas de la valoración profesional: el paciente puede completar y consultar sus respuestas, incluso históricamente; las correcciones posteriores conservan trazabilidad. La valoración profesional no se muestra automáticamente, sin limitar los derechos ARCO. La entrevista anterior no se comparte automáticamente al cambiar de psicólogo. Esta decisión no implementa el nuevo flujo ni cambia ahora la edición de la entrevista existente. Columnas, clasificación restante y representación de metadatos, adjuntos, versiones y alcance compartible siguen pendientes en AB-02/14.

## ADR-017 — Backoffice sin acceso clínico global ordinario

**Estado: APROBADA; emergencia ABIERTA y LEGAL A VALIDAR. Etapa: permisos en 2A. Regla: RN-27.**

**Decisión:** `superadmin`, `admin` y `support` sin acceso global ordinario a registros clínicos, entrevistas, notas, exportaciones ni alteración clínica. El acceso global que permitía el código era una brecha, no una excepción aceptada. Acceso de emergencia requiere diseño y revisión jurídica aparte; este documento no habilita puerta trasera ni rol de conciliación con acceso clínico global (AB-06/07).

**Primer PR de 2A, integrado como #7:** se retiró el bypass de `superadmin`, se deniegan las rutas y servicios clínicos a los tres roles administrativos y se proyectan explícitamente las respuestas operativas. El feed de auditoría del backoffice solo consulta eventos de revisión de psicólogos y solicitud/confirmación de recuperación, sin texto libre, pacientes, referencias clínicas ni secretos; los demás eventos históricos permanecen almacenados. Los vínculos administrativos conservan únicamente consulta operativa de datos básicos/estado, sin lectura ni escritura de notas ni exposición de invitaciones. Crear vínculos o cambiar cualquier estado desde backoffice está temporalmente bloqueado (403), incluso pending/ended/rejected: esas escrituras podían conceder o revocar acceso heredado y alterar responsabilidad clínica sin autorización bilateral. Se rechazan antes de consultar la base; el flujo seguro sigue pendiente; #7 no implementó episodios. No se crea autorización clínica independiente para administradores.

El modelo actual de rol único no representa doble autorización administrativa/clínica. La segmentación por episodio, archivo propio y sustitución segura del fallback `psychologist_patient_access` requieren el diseño de ADR-006/009 y una evolución posterior de datos (003 ya existe en #8, sin activación de permisos ni despliegue en base habitual); siguen pendientes de entrega autorizada.

## ADR-018 — Demo desechable y migraciones seguras para datos reales

**Estado: APROBADA como límite operativo. Etapa: planificación 2A. Regla: RN-28.**

**Decisión (aclaración transversal posterior):** PsicoPanel continúa en desarrollo, sin usuarios reales; los registros existentes son únicamente de demostración y son desechables. Para cualquier cambio futuro de arquitectura, infraestructura, esquema o decisión funcional, **no migrar datos demo ni exigir compatibilidad, atribución histórica, conciliación o interfaz de recuperación únicamente por preservarlos**: los escenarios ficticios pueden regenerarse de forma aislada conforme a ADR-019. Diferenciar historial técnico de migraciones SQL (que se conserva) de la migración de registros demo (innecesaria). Esta regla no autoriza borrar ni sobrescribir bases/volúmenes existentes: verificar primero entorno autorizado y ausencia de datos reales, y solicitar autorización específica para restablecer o eliminar. Antes de admitir usuarios/datos reales, revisar la política y acordar procedimientos legales/operativos de migración, conservación y recuperación. El diseño para futuros datos reales (ADR-009) no bloquea trabajo actual por supuestas necesidades de preservar demo. En aquel encargo documental 003 aún no existía. #8 ya integró su implementación y evidencia aislada; no autoriza despliegue. El presente encargo no toca bases o volúmenes ni ejecuta schema/seeds/migraciones.

## ADR-019 — Escenarios demo ficticios y reproducibles por subetapa

**Estado: APROBADA expresamente por el usuario como requisito de futuras implementaciones. Etapas: 2A–2E.**

**Decisión:** cada subetapa incorpora escenarios demo conforme implemente sus funcionalidades, con datos ficticios y reproducibles y distintas cuentas de psicólogos y pacientes. Deben permitir iniciar sesión y comprobar visualmente permisos, denegaciones y flujos, con estado inicial, pasos de acceso/recorrido y resultados esperados documentados. La cobertura por subetapa está en [roadmap.md](roadmap.md).

Datos y cuentas demo exclusivamente para desarrollo, aislados de datos reales y nunca habilitados ni cargados automáticamente en producción. Cada entrega debe incluir un procedimiento explícito y seguro de generación/restablecimiento: verificar entorno de desarrollo y destino aislado nuevo, detenerse si existe el destino o si no es desarrollo, y reproducir el estado inicial sin sobrescribir bases ni volúmenes existentes. Restablecer debe usar otro destino aislado nuevo; documentar selección de cuentas y comprobación del estado inicial. Los comandos y el mecanismo técnico se diseñarán en la implementación correspondiente; no se afirma que existan hoy.

**Consecuencia:** demo verificable y pruebas automatizadas obligatorias son entregables complementarios de cada subetapa; la demo no sustituye pruebas ni permite posponerlas hasta 3. El carácter desechable de la demo previa (ADR-018/RN-28) no autoriza sobrescribir bases existentes. Este acuerdo documental tampoco autoriza generar/restablecer datos ni ejecutar código, SQL, schema, seeds o migraciones ahora; cualquier actuación sobre la demo actual sigue requiriendo autorización separada. No cambia las propuestas de migración/rollout ni habilita demos en producción.

## ADR-020 — Perfil público opcional y directorio básico en 2A

**Estado: APROBADA como decisión de producto; implementación pendiente. Reglas: RN-30–RN-33.**

**Decisión:** cada psicólogo elige si publica su perfil; todos privados por defecto y solo aprobados pueden activar publicación. Visibilidad y recepción de nuevos pacientes son configuraciones independientes. Un profesional público puede no aceptar solicitudes; puede invitar directamente a pacientes conocidos aunque no acepte solicitudes públicas. Publicación nunca expone pacientes, expedientes ni relaciones terapéuticas.

Cualquier visitante consulta perfiles públicos sin registrarse. Solo pacientes autenticados y con verificaciones exigidas solicitan atención desde perfiles públicos que aceptan nuevos pacientes. En 2A entra exclusivamente directorio básico e información profesional mínima necesaria para vinculación inicial. Reseñas, reputación, filtros avanzados y funciones de red siguen en etapa 6 con diseño posterior de privacidad.

**Consecuencias y pendientes:** no publicar perfiles existentes automáticamente. Campos y defaults públicos están resueltos en ADR-026; suspensión/rehabilitación en ADR-027. Identificador, caché y comportamiento futuro de solicitudes en curso requieren definición técnica (AB-18). Aprobar un profesional no equivale a que elija publicar ni a garantía de reputación.

## ADR-021 — Vinculación inicial bilateral, separada del episodio

**Estado: APROBADA como decisión de producto; implementación pendiente. Reglas: RN-29/34–RN-36/40.**

**Decisión:** invitación profesional a paciente conocido: este se registra si hace falta, verifica datos y acepta expresamente; la invitación sola no crea episodio ni acceso. Solicitud del paciente: consulta perfil público que admite nuevos pacientes y envía petición, con mensaje breve opcional y sin exigir motivo de consulta. El profesional acepta o rechaza; si acepta, el paciente debe confirmar finalmente. Las confirmaciones y verificaciones completan la vinculación; la activación del episodio es una operación distinta, transaccional y sujeta además a la entrevista validada de ADR-029/RN-59.

El mensaje es privado y sensible: no aparece en directorio ni auditoría administrativa. Ninguna solicitud pendiente concede acceso clínico. ADR-030 sustituye la exclusividad global y la obligación histórica de usar cambio 2B ante cualquier episodio vigente: se admite vinculación para tratamiento independiente, sin modificar otros. La restricción de PostgreSQL 003 sigue efectiva hasta transición segura. Permisos clínicos por episodio, nunca por aparecer en directorio; no revelar tratamientos de otros consultorios.

**Consecuencias y pendientes:** la separación funcional de vinculación y episodio está aprobada. Como propuesta técnica, se recomienda persistir solicitudes/invitaciones fuera de `clinical_episodes` y no tratarlas como `care_relationships` activas que sincronicen permisos legacy. Estados/nombres de almacenamiento, API, locks, idempotencia, protección del mensaje y sucesoras de 003 son PROPUESTAS en el [diseño](../stage2a-identity-directory-intake.md). No cambian derivación, resumen, consentimiento adicional, archivo, ARCO ni responsabilidad vigente de ADR-002–ADR-018.

## ADR-022 — Cupo de solicitud inicial y prevención de abuso

**Estado: APROBADA como decisión de producto; parámetros y políticas técnicas ABIERTOS. Reglas: RN-37–RN-39.**

**Decisión:** máximo una solicitud inicial pendiente iniciada por paciente; ocupa cupo esperando respuesta o confirmación final. Es cancelable por el paciente y las solicitudes caducan. Debe haber protecciones contra solicitudes/cancelaciones masivas, automatización y acoso. Rechazar no debe permitir acoso reiterado ni impedir injustificadamente atención.

Invitaciones profesionales se administran separadamente del cupo del paciente. D-VIN-03 aprueba invitaciones independientes de profesionales distintos y prohíbe pendientes equivalentes de un mismo PSI al mismo destinatario; cuotas numéricas y otras colisiones siguen abiertas. ADR-030 sustituye únicamente la exclusividad global de episodios: el cupo inicial permanece, sin convertirse en prohibición de tratamientos paralelos. Su aplicación a solicitudes conjuntas requiere diseño. Tampoco se mezcla este cupo con el de cambio por paciente en RN-19.

**Pendiente de aprobación antes de habilitar los flujos:** números/mecanismos de límites, cooldown y conservación, plazos de solicitudes públicas y colisiones fuera del corte D-VIN. D-VIN-03 fija 14 días para invitaciones; D-VIN-05 aprueba protección compartida, cooldown y bloqueo específico sin fijar cifras. El diseño propone mecanismos, sin fijar valores ni reglas definitivas por defecto (AB-19/20).

**Actualización posterior D-VIN-08–14 (13 de noviembre de 2026):** el texto anterior conserva el corte de #67. Para invitaciones del primer incremento ya están aprobadas las cifras de D-VIN-09, conservación ficticia D-VIN-13 y unicidad D-VIN-14; sus mecanismos y política jurídica real siguen pendientes. [Precisiones vigentes](#decisiones-aprobadas-d-vin-08-a-d-vin-14--precisiones-del-contrato-bilateral); no se alteran cupo ni plazos de solicitudes públicas.

## ADR-023 — Registro independiente exclusivamente adulto y DOB global

**Estado: APROBADA e integrada en B (#11); sin despliegue habitual acreditado. Reglas: RN-41–43.**

La primera versión del registro independiente exige fecha de nacimiento válida y edad de al menos 18 años, comprobadas en backend; cumplir exactamente 18 sí permite registrarse. Rechazar fechas inexistentes o futuras y probar los bordes de edad. DOB pertenece a la identidad global, bajo control del paciente conforme ADR-012, no al episodio ni a la entrevista clínica.

**Aprobación en segunda revisión de B:** referencia única America/Mexico_City para calcular la fecha civil de registro desde el instante del servidor. No usar UTC ni zona del host/cliente para adelantar el cumpleaños. DOB 29/02 alcanza la elegibilidad el 01/03 en un año no bisiesto. Es política de producto para este alcance mexicano, sin conclusión jurídica ni política global/multizona; no afecta agenda 2E. Ambas decisiones fueron confirmadas expresamente antes de cambiar código.

El registro no exige motivo de consulta, entrevista, evaluación de riesgo, CURP ni documento oficial. No crea episodio, vínculo asistencial ni acceso profesional. Registro y consulta del directorio no requieren terminar verificaciones. Los contactos no prueban identidad física única y nunca provocan fusiones automáticas.

El flujo de menores, incluidos invitados por profesionales, sigue pendiente; no habilitar nuevas altas por rutas alternativas. Esto no autoriza bloquear atención o reinterpretar registros históricos de menores. Conservar datos previos sin deducir DOB desde edad/entrevista, identidad desde contactos, verificación desde existencia de cuenta ni episodios desde vínculos.

## ADR-024 — Verificación normal de email y teléfono

**Estado: APROBADA e integrada en B (#11) mediante simulación local; sin proveedor real. Reglas: RN-44–48.**

| Canal | Método | Vigencia | Reenvío mínimo | Cuota por destino en ventana de 24 h | Intentos |
| --- | --- | --- | --- | --- | --- |
| Email | Enlace único, de un solo uso | 24 horas | 60 segundos | Máximo 5 enlaces por dirección | Límite adicional de confirmación pendiente de diseño |
| Teléfono | Código temporal por SMS | 10 minutos | 60 segundos | Máximo 5 SMS por número | Máximo 5 intentos de validación por código |

Generar un desafío nuevo invalida el anterior del mismo flujo; no reinicia cuotas. Los tokens de email son impredecibles y los secretos de ambos canales se almacenan de forma segura, sin aparecer en logs, auditoría ni respuestas públicas. Proteger frente a automatización, fuerza bruta, reenvíos concurrentes, múltiples cuentas, consumo abusivo y bloqueo provocado por terceros. Exceder límites de SMS restringe temporalmente la operación, sin suspender toda la cuenta.

Entrega configurable mediante adaptadores y simuladores seguros de desarrollo/pruebas, sin email/SMS reales. Ningún proveedor comercial ni credencial de producción queda seleccionado o habilitado. Las operaciones sensibles que requieran identidad verificada deben comprobar en backend que ambos contactos vigentes están verificados; una sesión o una marca enviada por frontend no bastan. AB-23 bloquea las nuevas vinculaciones; ninguna operación clínica ya establecida exige ahora ambos contactos. Solicitar SMS exige email vigente verificado por aprobación adicional del encargo B. Ambos canales conservan evidencia independiente; cambio de email no revoca SMS. No se activan solicitudes nuevas.

## ADR-025 — Cambio de contacto, reautenticación y revocación

**Estado: APROBADA como producto; implementación C integrada en #12. Reglas: RN-49–50.**

Cambiar email o teléfono exige reautenticación reciente con contraseña, notificación al contacto anterior, verificación del nuevo e invalidación de la evidencia anterior del canal correspondiente. La confirmación debe ser consistente y revocar todas las sesiones mediante `session_version`, incluida la que hizo el cambio. El aviso no da veto al contacto anterior ni exige conservar acceso a él.

No modificar episodios, citas, notas ni historial clínico. La recuperación excepcional de identidad permanece pendiente y no se sustituye por un cambio inseguro de contacto.

La resolución AB-25 siguiente aprobó los acuerdos aplicables; C ya mantiene candidato separado del vigente, prueba temporal de reautenticación y avisos durables. Vigencia, tratamiento de fallos y carreras se detallan en el contrato C. Proveedor real, retención definitiva y operación productiva siguen pendientes; esta actualización no reabre los acuerdos aprobados.

### Resolución AB-25 — PR C, 19 de octubre de 2026

El usuario aprobó expresamente las ocho decisiones del análisis y autorizó implementar C desde main 5e549f5 (#11/B integrado), con pruebas y demos solo en destinos nuevos aislados y PR sin merge. Reautenticación 10 minutos ligada a cuenta/sesión/versión; candidato separado, verificado antes de sustitución explícita; una pendiente total, cancelación/sustitución e idempotencia; solicitud 24 horas sin extensión, verificación completada conservada hasta vencer solicitud. Email 24 horas acotadas por solicitud; SMS 10 minutos.

Avisos anterior al iniciar y completar, sin veto, con intención durable y reintentos máximos de 72 horas. No exigir acceso/verificación anterior; teléfono exige email vigente verificado. Cinco contraseñas incorrectas/15 minutos, cinco inicios/24 horas y diez cancelaciones/sustituciones/24 horas por cuenta; cuotas B compartidas y sin suspensión automática de login/clínica. Cifrado autenticado temporal, claves externas versionadas/rotables; purga de contenido operativo de avisos tras entrega/agotar reintentos y de solicitudes vencidas en máximo 24 horas mediante procesador. Auditoría mínima sin secretos y sin política definitiva de retención inventada. [Contrato y límites operativos](../contact-changes.md).

Esto autoriza C y 005 en sandboxes nuevos; no despliegue habitual, proveedores, recuperación excepcional, D, vinculaciones legacy ni activación de episodios. La protección no demuestra identidad física si se compromete también la contraseña. La entrevista previa ADR-029/RN-59–61 permanece pendiente e intacta.

## ADR-026 — Campos públicos y revisión selectiva profesional

**Estado: APROBADA como producto; implementación pendiente en PR D. Reglas: RN-51–55.**

Campos de primera versión: nombre profesional, fotografía opcional, formación académica, cédula profesional, especialidades, enfoque terapéutico, modalidad presencial/en línea/ambas, ciudad, estado, descripción profesional breve e indicador de recepción de nuevos pacientes. Sin precios, reseñas, agenda pública ni datos personales de contacto.

Perfil privado y recepción desactivada por defecto, con controles independientes. Solo profesionales aprobados pueden publicar; cuentas existentes no se publican automáticamente. Perfil público sin admisión sigue siendo válido y no debe impedir futuras invitaciones directas.

Foto, descripción, modalidad y ubicación se actualizan directamente. Formación, cédula y credenciales verificables requieren aprobación administrativa; especialidades y enfoque requieren revisión cuando impliquen credenciales verificables. AB-24 concreta catálogo controlado general y campos protegidos para declaraciones formales; el profesional no puede declarar una exención para evitar revisión.

Conservar públicamente la última versión aprobada durante revisión. La propuesta pendiente solo la ven titular y administradores autorizados para revisarla; `support` no obtiene acceso al contenido pendiente por ser lector operativo. Aprobar publica el cambio dentro de un perfil elegible y elegido público; no enciende el opt-in de un perfil privado. Rechazar conserva lo aprobado y comunica razón al titular. Registrar revisión y decisión sin acceso clínico. Ningún endpoint del titular puede cambiar aprobación o publicar credenciales pendientes.

La proyección pública será explícita y limitada, consultable sin autenticación, sin reutilizar DTO clínico/administrativo completo. Excluir pacientes, relaciones, cuentas privadas, notas de revisión y metadatos internos.

## ADR-027 — Retiro público y rehabilitación profesional

**Estado: APROBADA como producto; implementación pendiente en PR D. Regla: RN-56.**

Profesional suspendido, inactivo o sin aprobación vigente desaparece del directorio y no recibe nuevas solicitudes públicas. Consultar y modificar perfil deben comprobar elegibilidad en backend, sin revelar públicamente el motivo de suspensión.

Rehabilitar no republica ni reactiva recepción automáticamente: el profesional confirma nuevamente ambas preferencias. Conservar información aprobada, salvo credenciales que requieran revisión. No alterar, borrar, reabrir episodios ni restaurar relaciones o citas por rehabilitar la cuenta. Las solicitudes públicas siguen fuera de B/C/D; esta regla define su futura elegibilidad, no autoriza implementarlas.

## ADR-028 — Secuencia A/B/C/D y barrera legacy

**Estado: APROBADA la secuencia; A/B/C integrados en #10/#11/#12. D1/006 y D2/007 integrados en #17/#18. D3 integrado en #89 para ensayo ficticio. Reglas: RN-57–58.**

B implementa registro adulto, nombre propio, estados y verificación email/SMS, migración 004 y barrera legacy. El usuario aprobó AB-23: bloquear POST patients y request/invite/respond/accept-code para todas las cuentas, incluidos pendientes antiguos y rechazos. Se conservan los 403 administrativos de #7 y todos los accesos/pendientes existentes sin sync incidental. [Inventario revalidado](../stage2a-legacy-mutations.md).

No activar permisos por episodio ni retirar parcialmente fallback. C (contactos) fue autorizado e integrado; D (directorio/perfiles) requiere autorización propia. Solicitudes/invitaciones nuevas y recuperación excepcional siguen fuera. No modificar 001–003 ni la base habitual. La revisión de B/C se realizó en PR separados y ensayos nuevos aislados con demo ficticia ADR-019; esa autorización histórica no habilita operaciones en esta actualización documental.

## ADR-029 — Entrevista previa a la activación y autonomía de la cuenta

**Estado: APROBADA tras la revisión visual de PR #11. Reglas: RN-59–61. Precondición backend/base de datos PENDIENTE; fuera de PR B.**

La entrevista inicial es obligatoria antes de activar cualquier episodio terapéutico nuevo. El paciente puede aportar sus respuestas; el psicólogo responsable debe validar explícitamente que está completada y es suficiente para ese episodio. Una entrevista histórica de otro profesional o episodio no satisface automáticamente esta condición. No puede existir un episodio nuevo en estado active sin la validación previa correspondiente.

Vinculación bilateral y activación son operaciones distintas: vincular no activa por sí mismo el episodio. El ciclo de vida futuro deberá hacer cumplir esta precondición tanto en backend como en base de datos, con atribución de la validación al profesional y episodio correspondientes. Contratos, almacenamiento, transición y concurrencia se diseñarán en la entrega de episodios; no se crean ahora tablas, migraciones o un motor nuevo, ni se modifica 003/004.

La cuenta puede registrarse, iniciar sesión, administrar identidad y verificar contactos sin entrevista, psicólogo o episodio. Una entrevista pendiente no bloquea globalmente las funciones personales. B retira la apertura automática del modal: los pacientes con atención legacy pueden abrir y cerrar explícitamente su entrevista pendiente, sin marcarla completa por consultar/cerrar.

Se conservan los permisos y reglas concretas legacy: el paciente solo puede guardar por primera vez una entrevista; su edición posterior corresponde al profesional autorizado. Guardar una entrevista legacy conserva su significado actual y NO constituye la nueva validación de activación. No se crean entrevistas ficticias ni se marca completitud automáticamente. Las relaciones care_relationships con status=active no se reinterpretan como episodios activos ni se les aplica retroactivamente la nueva precondición.

Esta decisión precisa ADR-016/021 y los efectos de activación de RN-34/35/40: las aceptaciones de vinculación no bastan para activar. Solicitudes/invitaciones, atribución y permisos por episodio siguen pendientes, con fallback legacy intacto y nuevas vinculaciones bloqueadas.

## ADR-030 — Episodios paralelos, pareja y derivación por tratamiento

**Estado: APROBADA como producto el 20 de octubre de 2026; implementación PENDIENTE. Etapas: fundamentos 2A y flujos 2B, consentimiento adicional 2C y concurrencia 2D. Reglas: RN-62–73. Consolidación clínica documental del 28 de octubre de 2026.**

**Decisión:** un paciente global puede participar en varios episodios activos o pausados, con distintos profesionales; puede mantener terapia individual con uno y de pareja con otro. Pareja contiene exactamente dos pacientes registrados y un psicólogo responsable, en un tratamiento conjunto con identidad clínica propia, sin dividirlo en dos episodios individuales. **No se permiten dos episodios conjuntos activos simultáneos para la misma pareja**, aunque cambien profesional, objetivos u orden de los participantes (AB-37/RN-73). La semántica de episodios pausados requiere especificación antes de implementar esta restricción; no limita los tratamientos individuales independientes. No se aprueban familiar de tres o más, grupal ni varios corresponsables en un episodio.

Ambos pacientes deben aceptar expresamente el tratamiento y contar con entrevista inicial propia; el objetivo del tratamiento es conjunto. Antes de activar, el psicólogo responsable valida expresamente la completitud y suficiencia de las entrevistas conforme a ADR-029. Se admiten sesiones conjuntas e individuales, diferenciadas en agenda y notas, sin secuencia fija ni cuatro visitas obligatorias. Representación y garantía backend/DB pendientes (RN-69/70).

Crear tratamiento independiente no inicia ni exige derivación ni cambia atenciones previas. Derivar uno conserva las dos vías, resumen revisable, confirmaciones profesionales, autorización adicional separada, cancelación confirmada de futuras de ese tratamiento y cierre de origen/apertura de destino. RN-03 y la identidad inmutable de ADR-006 permanecen: no reasignar el profesional histórico, mover citas/notas/autoría ni reutilizar finalizados. El efecto del cambio se delimita al tratamiento; el cupo pendiente por paciente RN-19 se conserva, sin impedir nuevos tratamientos independientes. Su aplicación a pareja requiere diseño sin ampliar cupos por inferencia.

Derivar pareja requiere confirmación expresa de ambos pacientes y los demás requisitos de la vía correspondiente; si uno no acepta no se completa. Parciales sin acceso clínico anticipado. No se inventa resolución posterior, silencio, plazos, mayoría o aceptación unilateral. Confirmar derivación, aprobar resumen y autorizar antecedentes adicionales son actos distintos.

Participación explícita y permisos por episodio/participante/alcance, sin herencia de consentimientos ni acceso a otros tratamientos; proteger contra inferencia/enumeración. El psicólogo autorizado registra y consulta información clínica dentro de su episodio. Ningún integrante recibe automáticamente las notas profesionales, incluidos secretos o revelaciones individuales, ni se publican automáticamente sus aportaciones. El portal muestra seguimiento expresamente destinado al paciente, sus tareas individuales autorizadas y, para ambos, tareas compartidas, objetivos y resúmenes aprobados para ambos. Una comunicación o revelación deliberada en sesión sigue siendo decisión profesional, sin automatismos de la plataforma. Privacidad ordinaria aprobada; excepciones, publicación, DTO/API y permisos pendientes (AB-30/31). El acceso legal a datos y ARCO tiene procedimiento separado y revisión jurídica pendiente (AB-36); la privacidad del portal no deniega absolutamente derechos.

La participación en pareja es voluntaria: no se obliga a continuar contra la voluntad de un integrante. Su abandono definitivo impide continuar normalmente el episodio conjunto; una inasistencia aislada no equivale a abandono, no convierte automáticamente la sesión conjunta en individual ni finaliza automáticamente el episodio. Distinguir pausa temporal, finalización definitiva e inasistencia. El profesional gestiona y documenta la decisión clínica y operativa, conservando historial, autoría y datos; confirmaciones, transiciones, avisos y agenda quedan pendientes (AB-28/29/35). No extrapolar el procedimiento unilateral individual ni diseñar aquí la conversión a terapia individual con el mismo profesional tras el cierre; tampoco declararla universalmente prohibida o jurídicamente resuelta.

Solo el psicólogo responsable determina el cumplimiento de objetivos; el paciente consulta objetivos y progreso, sin evaluarlos ni registrar autopercepción de cumplimiento. Sí puede marcar tareas asignadas como realizadas. Se conservan exactamente los estados actuales de objetivos ([Issue #22](https://github.com/japh113/plataformaPsicologia/issues/22), RN-72); no se implementa esa corrección aquí. RN-27 y ADR-029/RN-59–61 permanecen íntegros.

**Fuentes y alcance de la evidencia:** [matrices anónimas de ambos cuestionarios](../couple-clinical-evidence.md), con las tres respuestas recibidas en cada uno, aclaración del propietario sobre la pregunta 15 y diferencias clínicas conservadas. El rechazo de los tres profesionales a dos terapias de pareja simultáneas respalda AB-37; su aprobación procede de la decisión expresa del propietario, no de convertir opiniones en reglas legales. Las discrepancias sobre continuidad individual, consulta de información reservada e inasistencias permanecen registradas. AB-36 sigue pendiente; ningún comentario sobre entrega de expedientes o COFEPRIS constituye conclusión jurídica.

**Sustitución y trazabilidad:** reemplaza solo exclusividad global y obligación de cambio por existir cualquier episodio en ADR-002/006/012/021/022 y RN-02/16/40; precisa alcance de ADR-003/008/014 y RN-03/05/18–21. Cupo inicial RN-37, identidad, verificaciones, historia, derivación y consentimiento conservados. [Tabla detallada y ejemplos](../parallel-couple-episodes.md#trazabilidad-de-reglas-sustituidas-y-conservadas).

**Diagnóstico del corte de aprobación de ADR-030:** `clinical_episodes_one_current_patient_idx` de 003 impide coexistencia; la fila de un paciente y sus FK no representan pareja. Requiere migración sucesora, participantes explícitos, pertenencia/autoría consistentes, permisos y transición coordinada del fallback legacy; esquema definitivo aún sin aprobar. No modificar 001–007 ni sus hashes. AB-23 y protecciones efectivas continúan hasta transición segura autorizada; no se implementa ni despliega nada en este PR. [Impacto, privacidad, dependencias y preguntas](../parallel-couple-episodes.md).

## ADR-031 — Consolidación clínica 2A y admisión en dos modalidades

**Estado: APROBADA como contrato funcional; implementación pendiente salvo las garantías identificadas abajo.** Fuente: encargo del propietario «PsicoPanel — Consolidación documental del contrato 2A» y su ampliación D12–D20, recibidos el 29 de octubre de 2026. Son resúmenes funcionales aportados en esta conversación, no transcripciones de la planificación anterior ni aprobación de todos sus posibles detalles. La investigación local previa de #39 planteaba alternativas; estas no pasan a aprobadas por coincidencia con un resumen.

**Precedencia:** complementa ADR-016/029/030 y RN-24/25/59–61/67/69. ADR-029 y RN-59–61 se conservan íntegros: entrevista propia suficiente y validación profesional explícita antes de todo episodio nuevo activo, exigibles en backend y DB. Se admiten dos modalidades: paciente responde y envía explícitamente desde portal, o psicólogo realiza y documenta una primera consulta clínica de admisión. La segunda requiere consentimientos aplicables, permiso clínico limitado y trazabilidad; no concede tratamiento ordinario ni historial ajeno. El flujo exclusivamente previo a consulta descrito en [#41](https://github.com/japh113/plataformaPsicologia/issues/41) queda ampliado por esta decisión, sin editar aquel corte histórico ni dar el Issue por resuelto. [Contrato de admisión y plantillas](../stage2a-identity-directory-intake.md#admisión-clínica-y-entrevistas--contrato-objetivo).

El catálogo **clínico D01–D11** es distinto de las propuestas técnicas **D-01–D-12** de vinculación y de las entregas profesionales D1/D2/D3. Los acuerdos de alto nivel no permiten escoger silenciosamente alternativas pendientes, ni fijar estados, tablas, endpoints, locks o políticas jurídicas. Clasificación y pruebas del corte actual: [privacidad/DTO](../patient-response-privacy.md#consolidación-2a--inventario-y-permisos-objetivo); reparto de entregas: [roadmap](roadmap.md#consolidación-2a--dependencias-y-entregas-acotadas).

| Decisión clínica | Acuerdo confirmado y relación con RN/ADR | Estado y etapa; precisión que sigue abierta |
| --- | --- | --- |
| D01 | Separar aportaciones del paciente y valoración/formulación profesional; clasificar textos clínicos mixtos por procedencia y finalidad. ADR-016, RN-24/25/67. | Aprobada, pendiente en 2A; clasificación mínima en matriz de DTO, sin reinterpretar campos legacy por su nombre. El resumen confirma el principio, no el texto literal ni todas las alternativas de la investigación. |
| D02 | Separar entrevista propia y revisión profesional, con envío explícito y borrador autoadministrado privado. Modalidades autoadministrada y dirigida según el acuerdo adicional de este encargo. | Aprobada, pendiente en 2A; complementa ADR-029/RN-59–61 sin alterar su barrera. Actos/alcance técnico de admisión y consentimientos aplicables por concretar. |
| D03 | Distinguir contenido individual, profesional y expresamente compartido; divulgación deliberada y destinatarios definidos. ADR-030/RN-67; granularidad de documento completo precisada por D15. | Aprobada, pendiente en 2A; no se elige una alternativa de consentimiento universal por recurso. Publicación que incorpore datos privados requiere autorización y criterio clínico/jurídico aplicables. |
| D04 | Metadatos de sesiones solo a sus destinatarios autorizados, incluidas sesiones individuales dentro de pareja. RN-67/70. | Aprobada, pendiente en 2A; no publicar existencia, fecha o señales indirectas de la sesión privada del otro. Operación ampliada de agenda en 2B/2D. |
| D05 | Tarea conjunta con seguimiento independiente por participante; completar la propia no completa la del otro. RN-26/72. | Aprobada, pendiente en 2A. Esquema técnico y visibilidad recíproca de las marcas no definidos; compartir instrucciones no basta para compartir seguimiento individual. Objetivos solo profesionales ya protegidos por #26. |
| D06 | Integridad y atribución de registros clínicos propios, archivo completo del profesional de sus episodios sin gestión ni acceso ajeno. RN-10/12/17/23, ADR-013. | Aprobada, pendiente de permisos 2A; historial de modificaciones ya integrado no equivale a finalización. Mínimo de identidad vigente visible en archivo y presentación histórica siguen por precisar; no autoriza contactos actuales completos por inferencia. |
| D07 | ARCO separado del portal, confidencialidad y conservación diferenciada. RN-13/14/24/27, AB-36. | Principio aprobado; validación jurídica/clínica pendiente en capacidades dependientes 2A/2C y etapa 5. No inventar plazos ni excepciones. |
| D08 | Distinguir legacy real de demo y no inferir episodio, participante, autor o validación. RN-28/43, ADR-018/019 y #43 prevalecen sobre preservar demos. | Regla documental vigente; futuros datos reales en 5 y rollout pertinente. No se construye migración, conciliación, compatibilidad ni recuperación de registros demo. SQL versionado se conserva. |
| D09 | Pausa/reanudación/finalización por episodio; reanudar conserva ID, finalizado exige otro. RN-03/21/71/73; precisión aprobada D09.1 debajo. | Fundamentos 003 integrados; flujo pendiente 2B. D09.1 concreta duración/revisión y confirmaciones sin resolver si un pausado reserva la dupla: AB-37 sigue abierto. |
| D10 | Borradores editables según estado del episodio, finalización explícita inmutable y adendas propias fechadas/con motivo. RN-23, ADR-013, #35; precisión aprobada D10.1 debajo. | Aprobada; diseño 2A, implementación por entrega; divulgación de adendas nuevas en 2C. D10.1 resuelve la regla funcional de pausa/cierre con borradores; mecanismos y conservación del texto descartado por diseñar, sin auto-finalizar. |
| D11 | Plantillas predefinidas, personalización limitada de secciones/preguntas validada clínicamente; conservar versión exacta enviada. | Aprobada, pendiente en contrato/entrega de entrevistas 2A. Amplía la decisión antes exploratoria #41; tipos/límites/mínimos clínicos aún por validar. Editor avanzado fuera del MVP. |

### Precisiones aprobadas D09.1 y D10.1 — Pausa, reanudación y cierre documental

**Fuente y precedencia:** precisiones funcionales aportadas expresamente por el propietario al continuar el PR Draft #44 el 29 de octubre de 2026; completan los resúmenes D09/D10, sin atribuir una transcripción literal a la planificación previa. Complementan RN-21/23 y ADR-030: concretan confirmaciones de reanudación y restringen la editabilidad ordinaria del borrador según el estado del episodio. Sustituyen únicamente las menciones de esta consolidación que dejaban sin decisión funcional la documentación durante pausa y la resolución de borradores al cierre. [#30](https://github.com/japh113/plataformaPsicologia/issues/30) aporta participantes/aislamiento y [#35](https://github.com/japh113/plataformaPsicologia/issues/35) finalización/adendas por autor; SQL 026 integra finalización y adendas privadas en tratamiento activo. El archivo profesional y las adendas históricas se coordinan con 4.3.

**D09.1 — Pausa prolongada y reanudación:**

- La pausa no tiene vencimiento automático. Tras **12 meses de inactividad** se solicita revisión del psicólogo, sin cierre automático ni cambio de estado por el mero transcurso del plazo.
- Reanudar exige confirmación de los participantes correspondientes y del psicólogo: en individual, paciente y psicólogo; en pareja, **ambos integrantes y el psicólogo**. Antes de reanudar se revisan permisos, consentimientos y verificaciones aplicables; no se presume vigencia por una confirmación antigua.
- Durante la pausa no se inicia nueva actividad clínica conjunta; se conserva además la prohibición de citas nuevas de RN-21. Reanudar autorizadamente conserva el ID; un episodio definitivamente finalizado no se reabre y una nueva atención exige otro episodio.
- Este acuerdo **no resuelve AB-37**: no decide si un conjunto pausado reserva la dupla ni autoriza crear o reanudar episodios conjuntos duplicados. Tampoco extrapola a pareja el procedimiento unilateral individual de pausa/cierre ni fija mecanismos de avisos, cálculo de inactividad o confirmaciones técnicas.

**D10.1 — Documentación durante pausa y cierre:**

- Las notas finalizadas permanecen inmutables. Los borradores profesionales existentes quedan bloqueados para edición ordinaria durante la pausa y recuperan la operación aplicable solo tras reanudación autorizada, con sus permisos y autoría correspondientes.
- Antes del cierre definitivo deben resolverse los borradores correspondientes a sesiones efectivamente realizadas: finalizar explícitamente los apropiados o descartar los no incorporables, con trazabilidad y **sin conservación indefinida del texto descartado**. No finalizar automáticamente ni inventar sesiones realizadas para resolver un borrador.
- Tras el cierre no se crean nuevas sesiones ni se editan borradores por el flujo ordinario. Las correcciones posteriores se tramitan mediante adendas o un procedimiento excepcional auditado. Esta previsión no define ni habilita tal procedimiento, no concede acceso clínico global y no permite sobrescribir una nota finalizada ni reabrir el episodio.
- Son borradores **profesionales de notas**, distintos de respuestas autoadministradas del paciente nunca enviadas. La regla de descarte no extiende a estos borradores los plazos de D13 ni autoriza borrar entrevistas, notas finalizadas o documentación clínica incorporada.

**Implementación y conservación pendientes, sin ampliar 2A:** los permisos por estado y la atribución se diseñan en 2A; pausa/reanudación y cierre se coordinan con 2B y la entrega de notas #35; divulgación posterior conserva RN-23/2C. No se aprueba implementación inmediata; el mecanismo para solicitar revisión a los 12 meses sigue por diseñar. El historial de filas de 001 hoy preserva versiones de modificaciones: no satisface por sí solo la distinción entre borrador descartable y documentación incorporada. Antes de implementar el descarte se debe diseñar su trazabilidad y conservación diferenciada, sin retener indefinidamente el texto descartado ni inventar un plazo; queda pendiente su mecanismo compatible con la historia protegida. RN-28 permanece íntegra: no migrar/conciliar demos, no modificar SQL histórico ni purgar o restablecer recursos existentes por este acuerdo.

### Acuerdos adicionales D12–D20 y exclusión D21

Fuente de esta tabla: resúmenes funcionales confirmados expresamente por el propietario en la ampliación de este encargo. Son acuerdos de producto adicionales; su registro no amplía automáticamente el MVP ni autoriza implementación. Los estados administrativos citados son etiquetas funcionales, no valores API/SQL aprobados.

| ID | Acuerdo funcional confirmado | Equivalencia, novedad o conflicto; etapa y condición |
| --- | --- | --- |
| D12 | Expediente/permisos independientes por episodio, también cuando se repite profesional; compartir solo contenido específico con autorización expresa, propósito, protección de terceros y auditoría; el original conserva custodia. | Refuerza RN-01/03/07/11/25/67. Aislamiento 2A; intercambio controlado 2C, responsabilidades/custodia a validar en 5. Sistema avanzado de intercambio fuera del MVP; evaluar procedimiento controlado, no crear uno por inferencia. |
| D13 | Borradores autoadministrados no enviados privados; entrevista dirigida es documentación profesional. Admisión abandonada puede cerrarse administrativamente a 90 días sin actividad, con aviso previo; borradores elegibles se eliminan 30 días después del cierre. Nunca eliminar documentación de conservación obligatoria. | Novedad condicionada a validación jurídica/clínica; privacidad de borrador en 2A, cierre/retención en entrega posterior de admisión y 5. No es finalización de episodio activo ni caducidad de solicitud RN-38. Definir elegibilidad, actividad, avisos y custodia antes de automatizar; no añadir otros plazos. |
| D14 | Portal: respuestas propias enviadas, documentos propios, ejercicios y materiales destinados. Acceso clínico/ARCO por procedimiento separado con identidad verificada, protección de terceros, entrega segura y auditoría, sin veto arbitrario del psicólogo. Gestión manual controlada admisible en MVP. | Equivale RN-13/24/25; documentos propios es ampliación funcional sin módulo general aprobado. Proyecciones existentes parciales en #25/#27; permiso 2A, divulgación 2C y operación jurídica 5. No autoriza exportación clínica administrativa global. |
| D15 | Separar información individual, profesional y expresamente compartida en pareja; destinatarios definidos; MVP con permisos por registro/documento entero. | Refuerza RN-67 y concreta granularidad 2A; no ACL por pregunta/párrafo ni acceso automático a aportaciones privadas ajenas. |
| D16 | Política comprensible de confidencialidad/consentimiento antes del tratamiento; revelación individual sin transmisión automática; profesional decide manejo considerando seguridad, violencia/coerción y obligaciones. Notificaciones no revelan consultas, secretos ni evaluaciones de seguridad. | RN-67/AB-30/36; límite de permisos/notificaciones 2A, encuadre y validación clínica/jurídica antes del uso dependiente; 2C/5. No automatizar decisiones clínicas, excepciones ni revelación. |
| D17 | Retiro definitivo impide operación normal de pareja y requiere pausa/cierre clínico. El restante puede solicitar episodio individual nuevo, incluso con el mismo profesional solo si es ética y clínicamente apropiado. Sin conversión, copia ni herencia; avisos neutrales. | RN-71 y AB-28/29; precisa la continuidad que antes quedaba abierta, sin aprobarla universalmente. Identidad/permisos 2A; transición/avisos 2B; revisión ética/clínica pendiente. No resuelve desacuerdo, plazos o pausados AB-37. |
| D18 | Cierre asistido de cuenta: verificar identidad, revocar sesiones y terminar participación; separar desactivación de solicitud ARCO de eliminación. Conservar expedientes exigibles, eliminación elegible controlada, proteger terceros y vía externa posterior. | Requisito nuevo de ciclo de cuenta; planificar con 2B/5, sin incluirlo automáticamente en MVP 2A. Revocación existente 002/C es insumo, no acredita este flujo. Procedimiento/retención jurídica pendientes; no borrar expediente al cerrar cuenta. |
| D19 | Baja profesional asistida con revisión administrativa y continuidad de pacientes activos, pausados e históricos; custodia/conservación/derechos, comunicaciones prudentes y revocación operativa tras verificaciones. Sin reasignación ni transferencias masivas automáticas. | Requisito nuevo; coordinar 2B y 5. No confundir con suspensión ya integrada ni habilitar acceso clínico administrativo. Procedimientos y responsabilidades requieren validación; no bloquea fundamentos 2A. |
| D20 | Estados administrativos funcionales mínimos Habilitado/Suspendido/Deshabilitado; denuncia distinta de infracción comprobada, medidas preventivas proporcionales ante riesgo serio, documentadas/auditables, revisión e impugnación. Avisos neutrales; suspensión sin borrar, cerrar episodios o reasignar. | RN-22/56, ADR-015/026/027 y D2 cubren parte de suspensión/revocación. Nuevo procedimiento de denuncia/medidas/impugnación pendiente; correspondencia de «Deshabilitado» con estado de cuenta existente no decidida. Gestión profesional posterior/2B/5; no renombrar enum ni permisos en este PR. |
| D21 | Propuesta sobre fallecimiento o incapacidad del profesional, no aprobada. | Fuera del contrato vigente y del MVP; no agregar obligaciones ni flujo. |

**Pendientes delimitados:** publicación de aportaciones privadas y protección de terceros; visibilidad recíproca de realización de tareas conjuntas; alcance del permiso de admisión dirigida y consentimientos aplicables; lectura profesional tras cancelación/admisión cerrada; mínimos clínicos de plantilla; archivo/identidad vigente; mecanismos de D09.1/D10.1, incluida trazabilidad/conservación diferenciada del texto descartado y procedimiento excepcional auditado; duplicados de pareja pausada AB-37; elegibilidad/retención D13 y procedimientos D18–D20. La regla funcional de resolución de borradores al cierre ya está aprobada en D10.1. No reabrir los principios aprobados para resolver mecanismos. D07/D12–D20 no constituyen dictamen jurídico ni obligación automática de implementar cada flujo en 2A.

### Precisión autorizada de entrevista dirigida — 18 de noviembre de 2026

El encargo expreso «Implementación autorizada: entrevista inicial dirigida (SQL 017)» aprueba este ensayo individual ficticio, posterior a #76. Consentimiento PAC específico antes de incorporar documentación; profesional autor/paciente sujeto, versiones incorporadas inmutables visibles al titular sin segunda publicación y borradores profesionales no visibles. PAC solicita corrección motivada de una versión; PSI acepta con nueva versión o rechaza con explicación, conservando historia y trazabilidad. Solicitud pendiente bloquea nuevas validaciones/elegibilidad futura sin modificar automáticamente valoración privada. Otra versión exige validación y evaluación de riesgo nuevas; riesgo/contexto siguen privados por referencia exacta.

La constancia es declaración profesional de realización con fecha servidor; no lleva motor de horarios, solapamientos o disponibilidad ni sirve como cita completada/appointmentId. Revocación conserva consulta propia de versiones incorporadas y bloquea nuevas lecturas/escrituras/replays profesionales, sin archivo implícito ni eliminación automática. Son precisiones aprobadas del incremento, sin nuevos identificadores de decisión ni aprobación de activación, agenda, pareja, mínimos clínicos reales, publicación general o despliegue. [Contrato y estado de implementación 017](../stage2a-identity-directory-intake.md#entrevista-individual-dirigida-ficticia--017).

## ADR-032 — Original profesional privado y procedencia técnica v1

**Estado: APROBADA por decisión expresa del propietario en el encargo de primera implementación posterior a #51.** Base `main` `9c31900dd1fed3b7c277eff00b781ef1a7415db6`. Complementa ADR-030/031, D10/D10.1 y D12–D16, sin alterar sus dependencias ni aprobar D21.

1. **Modelo híbrido C mínimo:** las notas clínicas originales son documentación profesional privada. Futuros materiales destinados a pacientes serán recursos separados, sin publicar ni modificar el original. No se autoriza todavía un sistema de documentos compartidos.
2. **Procedencia técnica verificable v1:** una nota nueva creada mediante el mecanismo restringido nace atómicamente con constancia persistente del contrato privado, episodio, paciente y autor correspondientes. Esta evidencia no prueba identidad humana ni consentimiento. Legacy y notas creadas fuera del mecanismo permanecen desconocidas; sin inscripción retroactiva ni clasificación por DEFAULT.
3. **Desarrollo incremental:** se autoriza exclusivamente la protección PostgreSQL interna y pruebas ficticias aisladas. Se mantienen prepared, allowed:false, audiencia operativa sin verificar y HTTP/frontend actuales. Resolver de audiencia, lectura positiva, edición privada/finalización/adendas #35, documentos destinados/publicación/revocación y consentimiento requieren incrementos posteriores autorizados.

[Contrato v1, roles, validador diferido, migración 010 y matriz de pruebas](../private-note-origins.md). Implementación integrada en [#52](https://github.com/japh113/plataformaPsicologia/pull/52), con evidencia de ensayo aislado. La privacidad del original no significa contenido finalizado: bloquear escritores legacy sobre las notas acreditadas no implementa el ciclo de #35 ni congela las notas antiguas. El resto del diseño documental de #51 conserva carácter propuesto.

## Decisiones aprobadas D-VIN-01 a D-VIN-07 — Vinculación bilateral

**Estado: APPROVED como producto el 13 de noviembre de 2026; implementación pendiente.** Fuente: encargo expreso del propietario «PsicoPanel — Encargo documental: invitaciones y vinculación bilateral segura (2A)», decisiones posteriores a #64, base observada `e2dbec786dc71ce9f31000497d52c1740cca7753` (#66). No es aprobación de propuestas técnicas de #64, D-01–D-12, nuevos endpoints, SQL o permisos. [Contrato y matriz de cumplimiento](../stage2a-identity-directory-intake.md#invitaciones-bilaterales-seguras--contrato-del-primer-incremento).

| Decisión | Acuerdo aprobado por el propietario | Frontera / pendiente |
| --- | --- | --- |
| D-VIN-01 | Alternativa A: propuesta de PSI aprobado y aceptación expresa PAC completan el acuerdo bilateral; sin segunda aceptación PSI por defecto. Resultado: «Acuerdo bilateral completado; admisión pendiente; tratamiento sin activar». B no seleccionada. | No concede entrevista, acceso clínico ni activación; precisa ADR-021/029, sin sustituir consentimientos propios de admisión. |
| D-VIN-02 | Flujo unificado por correo conocido legítimamente, sin revelar registro. Dirección futura incluye no registrados tras alta y verificaciones; registro nunca acepta. Primer código futuro exclusivamente adultos ya registrados y verificados. | Registro desde invitación posterior; sin SMS de invitación, proveedor real, D3 o código autorizado por este encargo. |
| D-VIN-03 | Invitación vigente 14 días desde emisión, vencida no aceptable; nueva emisión tras vencer. PSI retira pendientes; PAC rechaza. Sin dos pendientes equivalentes del mismo PSI al destinatario; distintos PSI independientes. Aceptación de un uso y reintentos sin renovar vigencia. | No exclusividad global ni cancelación de tratamientos independientes. Nombres técnicos, cuotas y colisiones con otras vías pendientes; cupo RN-37 no se aplica a invitaciones. |
| D-VIN-04 | Retirada invalida pendiente, no deshace aceptación completada. Antes de tratamiento cualquiera solicita desvinculación expresa con evidencia mínima. Suspensión impide emisión, aceptación y avance de admisión durante restricción aplicable. Deshabilitación invalida pendientes y bloquea nuevos acuerdos; rehabilitar no los restaura. | Episodio clínico administra pausa/cierre/transición aparte. D18–D20 conservan proporcionalidad, continuidad, revisión e impugnación; mapeo de Deshabilitado y efecto exacto de solicitud de desvinculación siguen por definir. |
| D-VIN-05 | Límites por PSI/destinatario efectivos entre réplicas, protección multiemisor, cooldown tras rechazo, bloqueo futuro por PSI específico, respuestas uniformes sin enumeración, restricciones temporales y auditoría mínima de sospechas. Sin importación masiva de contactos. | Ningún número de cuota/cooldown/retención aprobado; rechazar no impone prohibición permanente automática ni suspensión global de atención. |
| D-VIN-06 | PAC ve solo nombre PSI, foto opcional disponible/elegible, cédula solo acreditada con evidencia suficiente, propósito, consecuencias precisas y vencimiento. PSI conoce solo estado operativo necesario de sus invitaciones. Evidencia mínima verificable de propuesta/autor, identidades, condiciones y versión exacta, aceptación expresa e instantes servidor, rechazo/retirada/vencimiento/desvinculación y revocaciones pertinentes. | Sin búsqueda libre PAC, datos personales nuevos al PSI, expediente/entrevista/diagnósticos ni consentimiento clínico universal. Texto exacto, proyección y conservación requieren mecanismo/política aprobados. |
| D-VIN-07 | Seis garantías: enlace/token no vincula; alta no acepta; destinatario y condiciones originales inmutables sin redirección por contacto; correspondencia insuficiente impide aceptar y exige corrección segura o nueva invitación; PSI no elige cuentas por IDs internos; contactos compartidos/reciclados/ambiguos no vinculan a persona incorrecta. | Distinguir entrega, cuenta e identidad PAC. Para no registrado no inventar user_id; fijar contacto/propósito y resolver identidad posteriormente con evidencia suficiente, nunca por primer registro de ese email. Método de correspondencia seguro pendiente; B/C no lo acreditan por sí solos. |

**Precedencia delimitada:** complementa ADR-021/022/029 y RN-34/39; resuelve A, vigencia de invitación, independencia de emisores y principios de protección antes abiertos en AB-19/20. AB-19/20/22 permanecen parcialmente abiertos para mecanismos, números, otras vías y conservación. ADR-029, RN-59–61, AB-25, ADR-030/031/032 y D18–D20 se conservan; no se activa clínica ni se alteran originales/procedencia. El contrato identifica conflictos reales y decisiones que faltan, sin cambiar estas aprobaciones. Un mecanismo marcado PROPOSED no pasa a aprobado al integrar Markdown.

## Decisiones aprobadas D-VIN-08 a D-VIN-14 — Precisiones del contrato bilateral

**Estado: APPROVED como producto el 13 de noviembre de 2026; sin implementación ni activación.** Fuente: encargo expreso del propietario «PsicoPanel — Consolidación documental D-VIN-08–14», base verificada `6bcc23a01dedbab973fdad9b5fbb687075032bc5` (merge #68). Complementa D-VIN-01–07 integrado en #67; la sección anterior conserva íntegro lo conocido/aprobado en su corte. Sus pendientes se resuelven solo en los aspectos expresos siguientes. [Contrato canónico actualizado y pendientes por hito](../stage2a-identity-directory-intake.md#evaluación-crítica-y-decisiones-todavía-abiertas).

| Decisión / alternativa | Acuerdo aprobado | Mecanismo o política pendiente |
| --- | --- | --- |
| D-VIN-08 — B | Además del correo introducido por PSI, referencia temporal privada generada desde la cuenta autenticada del PAC, ligada al PSI exacto y propósito fijo, comunicada por canal de confianza independiente del correo de invitación. Servidor fija inmutablemente cuenta, paciente y destinatario al emitir; sin selección mediante IDs internos del cliente. Sin correspondencia suficiente no se crea invitación aceptable. Generar/entregar referencia no acepta. | Generación, almacenamiento, caducidad, consumo y prueba técnica suficiente. Email verificado, nombre coincidente, otro OTP al mismo buzón o declaración PSI no prueban correspondencia. Reconocer límites del mecanismo humano, sin falsa garantía técnica ni identificación oficial universal o afirmación de identidad civil verificada. Primer corte: adulto registrado, email y teléfono vigentes verificados. |
| D-VIN-09 — B | Parámetros iniciales configurables MVP: emisor **5 intentos/10 min y 20/24 h**; máximo **50 pendientes/PSI**; entregas por destinatario entre emisores **3/24 h y 10/7 días**; misma combinación PSI/PAC **una emisión/24 h**; tras rechazo **7 días** de cooldown de esa combinación; máximo **3 reenvíos durante los 14 días**; bloqueo específico hasta desbloqueo expreso PAC. | Cuotas persistentes compartidas por procesos/réplicas y controles por emisor, destinatario y combinación, sin enumeración. Bloqueo reversible sin suspensión global ni reactivación de pendientes al desbloquear. Resolver agotamiento deliberado por terceros y revisión. No aprueba otros números propuestos, Redis, CAPTCHA obligatorio o moderación genérica. |
| D-VIN-10 — A | Cualquiera termina unilateralmente el acuerdo preclínico completado, con efecto inmediato, sin veto ni confirmación de la otra parte. Admisión pendiente dependiente deja de avanzar; acuerdo terminado no se reutiliza como autorización. Conservar evidencia mínima y aviso neutral, sin eliminar expediente/documentación clínica. | Semántica transaccional con admisión pendiente y canales especiales autorizados, incluida actuación durante suspensión profesional. Tratamiento activo/pausado conserva su procedimiento propio de pausa/cierre/transición, sin cierre automático por desvinculación. |
| D-VIN-11 — A | D20 funcional: Habilitado puede emitir/recibir aceptaciones si cumple condiciones; Suspendido impide emitir, nuevas aceptaciones y avanzar a admisión durante restricción, manteniendo los **14 días originales sin pausar reloj**; Deshabilitado invalida definitivamente pendientes y bloquea nuevos acuerdos. Acuerdos históricos conservan evidencia sin habilitar nuevas admisiones. | Mapeo técnico exacto de estados y revocadores; sin equivalencias inventadas con SQL/API. Rehabilitar no restaura invitaciones invalidadas, permisos o preferencias. Avisos neutrales y decisión administrativa proporcional, justificada y trazable; denuncia no sanciona automáticamente. Clínica existente independiente; procedimiento administrativo general D18–D20 posterior. |
| D-VIN-12 — A | Aceptación explícita de condiciones versionadas e inmutables: mismo texto/versión presentados. Evidencia mínima de PSI/PAC exactos, invitación/propuesta original, condiciones exactas/versión presentada, acto expreso PAC, fechas servidor y transiciones pertinentes. Cambio sustancial exige propuesta nueva. | Texto final de interfaz y representación criptográfica/persistente. Explicar que acuerdo completado deja admisión pendiente, no inicia tratamiento ni concede acceso clínico, y no constituye consentimiento informado universal. Sin firma electrónica avanzada ni contratos extensos por defecto en MVP. |
| D-VIN-13 — A | Categorías y parámetros iniciales **solo para pruebas ficticias**: tokens/secretos se invalidan al consumir/revocar/vencer y se eliminan de forma segura; contacto cifrado hasta terminal, máximo **14 días**; contadores hasta fin de ventana, máximo **7 días**; invitaciones terminadas sin acuerdo, evidencia mínima **90 días**; sospechas, evidencia mínima **30 días**, salvo incidente que justifique extensión; acuerdos completados, evidencia mientras estén vigentes. | Plazo posterior del acuerdo pendiente de validación jurídica: **12 meses tras desvincular sigue siendo hipótesis**, no política legal aprobada. Política definitiva para datos reales, respaldos, supresión, bloqueo y ARCO exige revisión jurídica previa. Evidencia de vinculación separada de expediente y obligaciones de custodia independientes; sin inventar plazos legales. |
| D-VIN-14 — A | Único acuerdo preclínico vigente por combinación exacta PSI–PAC–propósito. Sin pendientes equivalentes duplicados ni renovación del vencimiento, ni otro acuerdo equivalente mientras exista uno vigente. Tras desvinculación, nueva propuesta con verificación/aceptación nuevas y cuotas/bloqueos. Prevención transaccional de duplicados concurrentes. | Taxonomía de propósitos y mecanismo de unicidad. PSI distintos independientes, sin exclusividad clínica global ni impedir tratamientos independientes posteriores, incluso con mismo PSI. Episodios no heredan permisos, consentimientos o condiciones; no inventar restricciones futuras de episodios. |

**Precedencia vigente:** precisa ADR-021/022 y RN-34/39/48 solo para este corte. Las menciones anteriores a números, correspondencia o efecto de desvinculación abiertos describen sus cortes; D-VIN-08–14 resuelve producto/valores expresos, no los mecanismos restantes. AB-19 queda parcialmente resuelto en desvinculación/restricciones/evidencia; AB-20 en cuotas y duplicados; AB-22 en categorías/valores ficticios. Otras vías, mecanismos y política jurídica siguen abiertos. AB-23, ADR-029/RN-59–61, ADR-030/031/032, D09.1/D10.1 y D18–D20 mantienen sus fronteras: acuerdo bilateral, permiso de admisión y episodio son distintos. Sin nuevas relaciones legacy, clínica, activación, publicación, proveedores ni permisos por este acuerdo. D21 no aprobada; las propuestas técnicas conservan `PROPOSED` aunque se integre este Markdown.

## Solicitudes públicas individuales — Decisiones A–E aprobadas

| Decisión | Aprobación del propietario para #31 |
| --- | --- |
| A. Vigencia | Siete días para responder y siete desde la aceptación para confirmar, con cota total de 14 días. Una solicitud inicial pendiente por paciente en ambas esperas. El paciente puede cancelar en cualquiera. El profesional puede rechazar antes de aceptar y retirar su aceptación antes de la confirmación. Los terminales liberan el cupo. Los reintentos conservan las fechas y el reloj servidor se comprueba después de los bloqueos pertinentes. |
| B. Elegibilidad | Desactivar la recepción o retirar el perfil impide nuevas solicitudes y permite resolver las existentes mientras se mantengan las otras garantías. La suspensión detiene el avance y conserva el plazo. La pérdida de acreditación o la deshabilitación invalida pendientes definitivamente. La renovación continua conserva las solicitudes aunque la publicación quede temporalmente apagada. Los acuerdos y la atención posterior conservan sus propios revocadores. |
| C. Colisiones | La solicitud consume solo el cupo del paciente. Un proceso pendiente equivalente o un acuerdo vigente del mismo profesional, paciente y propósito dirige al proceso existente. Se preservan las invitaciones de otros profesionales y D-VIN-14. Cada parte actúa expresamente en su vía. |
| D. Mensaje | Hasta 300 caracteres de texto plano, opcional, cifrado y separado del expediente. La lectura se limita a las partes autorizadas mientras esté vigente. Retirada de acceso al llegar a terminal y limpieza en 24 horas como máximo dentro de las condiciones del ensayo. Evidencia mínima durante 90 días para terminales sin acuerdo. Retención para operación real, respaldos, ARCO y denuncias requieren validación posterior. |
| E. Abuso | Configuración persistente compartida entre réplicas. Valores iniciales de 5 intentos en 10 minutos y 10 en 24 horas por paciente, una solicitud al mismo profesional en 24 horas, 7 días tras rechazo y 50 solicitudes pendientes por profesional. Los terminales conservan el consumo de límites. Un reintento idempotente conserva su operación. Se respetan los bloqueos específicos y las cuotas de invitaciones. |

La incorporación profesional aprobada tras acreditar la versión exacta satisface la habilitación bilateral ordinaria. Suspensión y deshabilitación expresas prevalecen. Para solicitar se requiere adulto autenticado y activo con identidad y ambos contactos vigentes verificados. El acuerdo admite un origen inequívoco de invitación o solicitud. Las condiciones exactas y los actos quedan registrados. La confirmación completa únicamente el acuerdo y deja la admisión pendiente. [Contrato de implementación](../stage2a-identity-directory-intake.md#solicitudes-públicas-individuales-en-el-ensayo)

## MVP individual y evolución incremental

**APROBADO por el propietario el 2 de diciembre de 2026**, como parte de la consolidación posterior al hito 3.

El primer MVP comprende identidad, autenticación, gestión de cuenta, acreditación profesional, directorio, captación, vinculación bilateral, admisión y consentimiento. La atención incluye primera consulta, continuidad de sesiones, expediente por episodio, notas finales y adendas, objetivos conforme a RN-72, tareas, seguimiento, pausa, reanudación y cierre seguro. Cada entorno autorizado exige sus garantías de seguridad, privacidad y operación.

El tratamiento de pareja se pospone hasta después del MVP individual. ADR-030 y las decisiones aprobadas sobre pareja conservan su validez. La estrategia C de retirada selectiva continúa sujeta a autorización, revisión de consumidores y pruebas.

Se mantiene React, Vite, Express y PostgreSQL. La evolución de arquitectura, rendimiento y experiencia de usuario acompaña los incrementos cuando exista un consumidor real, un problema demostrado o una necesidad concreta. La consolidación general de arquitectura queda fuera del trabajo previo al hito 4. La incorporación de frameworks, dependencias arquitectónicas o infraestructura distribuida requiere una necesidad justificada y su propio alcance.

Se autoriza la consolidación documental y del backlog, el mantenimiento focalizado de dependencias y el diagnóstico de CI antes de la continuidad clínica. La implementación del hito 4 requiere autorización propia. [Secuencia funcional y posteriores al MVP](roadmap.md#planificación-vigente-por-hitos-funcionales)

## Resolución D1 — Persistencia y división interna

**Antecedente aprobado para D1:** D1 fundamentos privados/006, D2 gestión privada y estado restringido, D3 directorio; en ese encargo solo D1 autorizado en rama nueva, pruebas nuevas aisladas y PR Draft sin merge. [Contrato y mecanismos concretos](../professional-persistence.md). No se aprueban API, autenticación o publicación por implicación.

AB-18/24/27 están resueltos como producto según sus filas. Retención específica de propuestas, versiones, observaciones y fotografías: aprobada su necesidad, sin plazos ni borrado automático autorizados; los 14 días CI son independientes. Criterios operativos de evidencia/vigencia, catálogo concreto, comunicaciones autorizadas y tratamiento de afirmaciones en texto libre se concretan antes del flujo correspondiente D2/D3.

## Asuntos abiertos y momento de resolución

Antecedente del encargo D2, integrado mediante #18: D1 ya estaba integrado en #17; se autorizó implementar D2 privado en rama nueva, ensayos nuevos aislados y un PR Draft sin merge. Se concretan edición privada de descripción plana acotada, catálogo inicialmente vacío, mensajes explícitos al titular sin copiar review_notes históricas y cuotas sin purgas definitivas. Evidencia registra fuente, responsable, fecha y resultado, pero aprobación operativa permanece bloqueada hasta aprobar criterios por acreditación. [Contrato D2](../private-professional-management.md). D3, vinculaciones, proveedores y despliegue no quedan autorizados.

Los puntos siguientes conservan cuestiones **ABIERTAS**. AB-02 y AB-13 tienen decisiones de producto aprobadas explícitas arriba; solo sus detalles indicados siguen pendientes:

| ID | Pregunta a resolver | Antes de |
| --- | --- | --- |
| AB-01 | ¿Seleccionar antecedentes por categorías, por registros o una combinación? ¿Cómo confirmar y mostrar el alcance final al paciente? | Especificar 2C |
| AB-02 | Entrevista por episodio, respuestas propias históricas separadas de valoración profesional, trazabilidad y no divulgación automática: APROBADO en ADR-016. Pendiente: clasificar campos restantes y representar metadatos, adjuntos, versiones y alcance compartible. ADR-029 agrega la validación profesional explícita antes de activar un episodio nuevo, sin implementarla en B. | Modelo/permisos 2A; divulgación 2C |
| AB-03 | ¿Qué procedimiento separado atenderá solicitudes de acceso clínico/ARCO sin bloqueo arbitrario? La visibilidad ordinaria está decidida en RN-24; notas no visibles automáticamente. | Diseño aplicable y revisión de 5; no limitar derechos por UI |
| AB-04 | ¿Quién verifica identidad y firma presencial, con qué evidencia, independencia, estados y controles? ¿Cómo tratar evidencia incompleta o impugnada? | Consentimiento presencial de 2C |
| AB-05 | ¿Qué duración tendrá el permiso, cuál será la metodología de autorización/verificación y qué ocurre al ampliar alcance, corregir versiones, caducar o revocar? | Contratos de 2C |
| AB-06 | Para datos reales, ¿qué evidencia permite atribuir legacy sin inventar autoría y cómo resolver inciertos con acceso mínimo/auditoría compatibles con RN-27? No exige salvar manualmente la demo desechable. | Migración/permisos 2A |
| AB-07 | ¿Qué política de emergencia/excepción, base, necesidad y auditoría puede validarse jurídicamente? La prohibición de acceso clínico global ordinario de superadmin/admin/support ya está decidida. | Antes de cualquier flujo excepcional; revisión de 5 |
| AB-08 | ¿Qué estados API, orden detallado, caducidad y errores corresponden a las dos vías, rechazos y cancelaciones? ¿Cómo restringir rutas heredadas/invitaciones? Primer vínculo bilateral, cierre sin sucesor y solicitud única/cancelable ya están decididos. | Especificación 2A/2B |
| AB-09 | ¿Cómo resolver espera, recurrencias, conflictos y atribución incierta en cambio/pausa/cierre? Cancelación confirmada de futuras al cambiar y pendientes no completados al cierre ya están decididos. | Flujos 2B; concurrencia 2D |
| AB-10 | ¿Cuándo se activa el acceso de antecedentes respecto al cambio? ¿Cómo pedir permiso nuevo sobre notas de A en B→C? ¿Qué garantías tienen consultas en curso al revocar? | Especificación de 2C |
| AB-11 | ¿Qué almacenamiento temporal y zona gobiernan consultorio/paciente, API/UI y día clínico? ¿Cómo mantener interpretación de datos legacy? | Diseño de 2E |
| AB-12 | ¿Qué roles jurídicos reales, avisos, contratos, conservación, respaldos, restauración y controles operativos se requieren en México? | Diseño aplicable de 2C y salida de 5 |
| AB-13 | Verificación normal de correo/teléfono, sin fusión por contactos; revisión excepcional no clínica por soporte autorizado, auditada y con evidencia adicional cuando proceda: APROBADO en ADR-012. Pendientes los métodos técnicos concretos de verificación excepcional y recuperación. | Identidad/alta 2A y cambio directo 2B |
| AB-14 | Fundamentos de episodios/atribución aprobados en ADR-006. Pendientes contratos/permisos, identidad, notas/adendas y sustitución de todas las rutas heredadas. | Implementación aplicable 2A |
| AB-15 | ¿Qué locks/transacciones, idempotencia, errores y coordinación de lectores/escritores preservan integridad por episodio/participante, tratamientos paralelos, cambios atómicos, pausa/cierre/suspensión y agenda (ADR-030)? | Diseño 2A/2B, ampliación 2C/2D |
| AB-16 | ¿Qué estado técnico, procedimiento y actores resuelven citas pendientes por suspensión, respetando privacidad y sin cancelación automática? | Permisos 2A y flujo 2B; agenda 2D |
| AB-17 | Diseño/ensayo de fundamentos 003 aprobados en ADR-009. Pendientes resolución de legacy real, activación de atribuciones/permisos y autorización/ensayo del rollout de cada entorno. | Antes del despliegue y activación de 2A |
| AB-18 | APROBADO: ID público aleatorio, opaco, estable, independiente y no reutilizable; flags privados/apagados e independientes; retiro en nuevas consultas y sin caché compartida inicial; rehabilitar no restaura flags. Persistencia D1; lectores y reconfirmación D2/D3. Solicitudes pendientes fuera de D. | D1 persistencia; D2/D3 con autorización independiente |
| AB-19 | D-VIN-01/03/04 y 08/10/11/12 resuelven A, 14 días, referencia privada dirigida, terminales, desvinculación unilateral inmediata, efectos funcionales de restricciones y evidencia/versiones exactas. Pendientes mecanismos de referencia, estados/revocadores, transacciones, texto final, idempotencia y otras vías/solicitudes públicas. | Habilitar solicitudes/invitaciones 2A |
| AB-20 | D-VIN-03/05/09/14 aprueban independencia de emisores, cifras iniciales configurables, antiabuso compartido/cooldown/bloqueo reversible y único acuerdo vigente PSI–PAC–propósito. Pendientes mecanismos transaccionales, propósito concreto, agotamiento malicioso/revisión y colisiones con otras vías; sin exclusividad clínica. | Habilitar solicitudes/invitaciones 2A |
| AB-21 | B requiere prefijo internacional explícito y normalización sintáctica (sin inferir país); permite teléfonos compartidos sin unicidad/fusión. Política definitiva de números reciclados/unicidad y entrega comercial pendientes; recuperación AB-13 no habilitada. | Identidad PR B; proveedor antes de producción |
| AB-22 | D-VIN-13 aprueba categorías/valores iniciales solo para pruebas ficticias; acuerdos vigentes conservan evidencia, plazo posterior y política real/respaldos/supresión/bloqueo/ARCO requieren revisión jurídica. 12 meses tras desvincular sigue hipótesis. Mecanismos de acceso/cifrado/llaves/limpieza e idempotencia aún pendientes. | Guardar datos sensibles de vinculación 2A; revisión jurídica aplicable |
| AB-23 | APROBADO e implementado en B: cinco rutas legacy bloqueadas globalmente; pendientes conservados sin respuesta; clínica establecida preservada sin exigir verificaciones adicionales. Nuevas vinculaciones futuras exigirán ambas; no implementadas. | Cerrado para B; integrado en #11 |
| AB-24 | APROBADO: catálogo controlado de enfoques generales; acreditaciones formales en campos protegidos sin exención del cliente; versiones separadas, revisión exacta, razones comunicables y observaciones internas separadas. Rehabilitación exige revisar vigencia no sustentada. D1 prepara almacenamiento; criterio operativo, catálogo y retención concreta pendientes para D2/D3. | D1 persistencia; D2/D3 con autorización independiente |
| AB-25 | APROBADO para C: resolución del 19 de octubre de 2026 y contrato de cambio seguro. Integrado en #12, sin despliegue habitual acreditado. | Cerrado para el alcance C; retención definitiva de auditoría y operación productiva pendientes |
| AB-26 | Segunda revisión B: APROBADA referencia civil America/Mexico_City obtenida del reloj servidor, independiente del host/cliente, solo para registro mexicano B; DOB gregoriana y cumpleaños exacto, con 29/02 elegible el 01/03 en año no bisiesto. No define todas las zonas mexicanas ni cambia agenda 2E; cuotas 60 s/5 por 24 h tanto por cuenta como destino, 5 intentos SMS por código y email previo aprobado. Abuso multicuenta aún puede agotar teléfono compartido; límites por red/costo, mecanismos antiautomatización de producción y revisión siguen pendientes antes de envíos reales. | B parcial; endurecimiento antes de producción |
| AB-27 | APROBADO: acceso restringido al estado propio de pending_review/rejected/suspended sin clínica, con estado vigente, revocación y expiración; cuentas globalmente inactivas siguen rechazadas. Implementación exclusiva D2; D1 no modifica autenticación. | D1 persistencia; D2/D3 con autorización independiente |

Los fundamentos integrados en #8 están delimitados en ADR-006/009; AB-06 no autoriza atribución legacy. Antes de activar el resto de 2A deben cerrarse las propuestas y asuntos bloqueantes aplicables, especialmente AB-02/06/08/13–AB-22. Los mecanismos técnicos D-01–D-12 permanecen PROPUESTOS salvo los requisitos de producto expresamente resueltos en ADR-023–028 y D-VIN-01–14. AB-23 fue aprobado expresamente en el encargo B; el resto de propuestas no se aprueba por aceptar la división. Los requisitos de producto aprobados no aprueban todos los detalles técnicos de 2A. No inventar respuestas de 2C para cerrar este PR documental; dividir encargos y dependencias según [roadmap.md](roadmap.md).

Pareja y tratamientos paralelos (ADR-030): principios aprobados y mecanismos pendientes. Las precisiones siguientes sustituyen las preguntas de producto originales; no cierran los bloqueos técnicos ni la revisión jurídica:

| ID | Principio aprobado y pendiente específico | Momento bloqueante |
| --- | --- | --- |
| AB-28 | APROBADO: abandono definitivo de un integrante impide continuar normalmente el episodio conjunto; una ausencia aislada no es abandono. Pendientes confirmación, transiciones y resolución de agenda, sin cierre automático por inasistencia (RN-71). | Ciclo de pareja 2A/2B |
| AB-29 | APROBADO: participación voluntaria, nadie obligado a continuar; distinguir pausa temporal, finalización definitiva e inasistencia. Profesional gestiona/documenta sin imponer continuidad. Procedimiento, avisos y transiciones pendientes (RN-71). | Pausa/cierre 2B |
| AB-30 | APROBADO: privacidad ordinaria RN-67, notas sin entrega automática y comunicación deliberada como decisión profesional. Pendientes excepciones, criterios de publicación y tratamiento de derechos de acceso; revisión jurídica AB-36. | Privacidad 2A; resumen/consentimiento 2B/2C |
| AB-31 | APROBADO: seguimiento destinado a cada paciente, tareas individuales propias autorizadas y contenido compartido aprobado para ambos. Pendientes DTO/API y permisos por participante (RN-67). | Permisos y UX de pareja 2A |
| AB-32 | APROBADO: entrevista inicial propia de cada integrante, aceptación expresa de ambos y objetivo conjunto; validación profesional previa ADR-029 intacta (RN-69). Presentación, atribución y garantía técnica backend/DB pendientes. | Antes de activar pareja 2A |
| AB-33 | APROBADO: una negativa impide completar derivación conjunta y las aceptaciones parciales no conceden clínica. Alternativas y resolución posterior pendientes, conservando las dos vías (RN-65). | Derivación de pareja 2B |
| AB-34 | ABIERTA la prevención de duplicados y concurrencia sin exclusividad global por paciente; debe respetar la prohibición aprobada de AB-37 sin imponer límites a tratamientos individuales independientes. | Vinculación/concurrencia 2A |
| AB-35 | APROBADO: sesiones conjuntas e individuales diferenciadas en agenda/notas, sin secuencia fija; ausencia sin conversión automática ni cierre automático (RN-70). Pendientes agenda, tratamiento operativo de inasistencias y atribución, conservando reglas vigentes. | Agenda 2A/2B/2D |
| AB-36 | LEGAL A VALIDAR: revisión jurídica mexicana de consentimiento, confidencialidad, datos, entrega de expedientes y procedimiento ARCO pendiente. Opiniones clínicas no establecen obligaciones ni restricciones legales; privacidad ordinaria no es denegación absoluta de derechos. | Diseño de pareja y preparación para producción |
| AB-37 | RESUELTA COMO PRODUCTO: no permitir dos episodios conjuntos activos simultáneos para la misma pareja, aunque cambien profesional u objetivos (RN-73). Pendientes semántica de pausados y mecanismo técnico seguro antes de implementar. | Alcance/vinculación 2A; implementación pendiente |

## Acreditación manual e incorporación profesional

**APROBADO para #28 e integrado en #87 para ensayos ficticios.** La revisión humana es la vía principal del MVP. La vía estándar exige licenciatura en Psicología, cédula comprobada, título e institución correspondientes y cotejo humano de la identidad y titularidad. Las fuentes confiables, fechas, revisor, resultados por comprobación, referencias disponibles y motivo forman evidencia de la versión exacta. Casos ambiguos, equivalencias y titulaciones extranjeras que excedan la vía estándar esperan confirmación competente. Son criterios internos de producto.

- El registro profesional nuevo permite una incorporación privada y restringida mientras la cuenta está pendiente. El titular puede presentar, consultar y corregir información propia. La primera activación exige acreditación vigente y aprobación de cuenta. Al cumplir ambas, la cuenta obtiene las funciones ordinarias actualmente autorizadas, incluida la disponibilidad y el inicio de los recorridos habilitados. Siguen aplicando AB-23, consentimientos, autorizaciones por episodio y precondiciones de activación.
- Una revisión puede aprobar, quedar inconclusa, devolver para corrección o rechazar con motivo comunicable. La devolución cierra esa propuesta. Un resultado inconcluso conserva su revisión pendiente. La resolución corresponde a la versión exacta. Una propuesta posterior rechazada conserva la acreditación anterior vigente salvo evidencia fundada que afecte su validez.
- La vigencia interna es de 12 meses desde la comprobación sustentada. Puede pedirse revalidación anticipada con motivo fundado. Revalidar datos sin cambios conserva la versión aprobada y agrega evidencia. Un cambio requiere otra propuesta. El vencimiento se evalúa con el reloj del servidor y conserva los controles de elegibilidad y retiro de preferencias. Los efectos clínicos adicionales requieren decisión propia.
- El cotejo de identidad se hace fuera de la aplicación. Se conserva el registro estructurado de método y resultado, sin copias de documentos, CURP, fotografías de identificación, grabaciones ni e.firma.
- Los enfoques terapéuticos son opcionales y declarativos. Cognitivo-conductual, sistémico y humanista son opciones candidatas sujetas a validación profesional. Se difieren especialidades, certificaciones, formación adicional y automatización. Antes de uso real se requiere validar criterios, procedimiento de identidad, privacidad, conservación, eliminación y autorización operativa.

## Directorio optativo y perfil profesional

**APROBADO para #29.** [ADR-020](#adr-020--perfil-público-opcional-y-directorio-básico-en-2a), [ADR-026](#adr-026--campos-públicos-y-revisión-selectiva-profesional) y [ADR-027](#adr-027--retiro-público-y-rehabilitación-profesional) conservan el consentimiento expreso, la recepción independiente y la elegibilidad vigente. Estas precisiones delimitan el primer directorio ficticio.

- La descripción pública se genera con información profesional autorizada mediante una plantilla fija. El texto de presentación privado queda en el perfil del titular. La información académica corresponde a la versión aprobada exacta. Las comprobaciones se presentan como simuladas.
- Cognitivo-conductual, sistémico y humanista se muestran como enfoques generales declarados y opcionales. El catálogo sigue siendo candidato para ensayos. Especialidades formales, certificaciones y formación adicional conservan su alcance posterior.
- El directorio incluye nombre profesional, ciudad, estado, modalidad y recepción como criterios básicos de búsqueda. Las consultas son anónimas y la publicación es voluntaria. El acceso para solicitar atención se decide en [#31](https://github.com/japh113/plataformaPsicologia/issues/31).

La presentación previa confirma la información que compartirá el titular. La pérdida de elegibilidad retira las nuevas lecturas, y recuperarla exige una nueva elección. [Contrato de D3](../identity-directory-delivery-plan.md#implementación-d3-y-demo-del-directorio).

## Acciones y supuestos no aprobados

**Estado: NO APROBADA para el alcance actual**, o incompatibles con las reglas firmes según se indica:

- En este encargo documental: modificar backend/frontend, crear o ejecutar migraciones, modificar 001/002/003, ejecutar schema/seed, tocar la base habitual, crear/eliminar contenedores o volúmenes, o hacer merge. La autorización histórica de #8 para ensayar 003 en destinos propios no se extiende a este encargo; no autoriza despliegue ni atribución histórica.
- Tratar como aprobados los nombres/tablas/estados/API/locks/cifrado/plazos propuestos para identidad y vinculación, o los mecanismos pendientes de 2B/2C. Los fundamentos específicos de 003 sí fueron aprobados en ADR-006/009 e integrados en #8.
- Implementar ahora la red estatal/nacional, migración móvil, emergencias o un flujo break-glass por aparecer en la visión futura.
- Conceder expediente por red o backoffice, varios responsables simultáneos en un mismo episodio, heredar consentimiento, compartir automáticamente historial, reutilizar episodios finalizados o cambiar autoría: incompatibles con RN-01–RN-12/27/62–68. Tratamientos paralelos sí están aprobados como producto por ADR-030, con implementación pendiente; no retirar por ello protecciones existentes.
- Convertir carga/casilla profesional en consentimiento verificado, bloquear derivación por negar antecedentes adicionales con resumen aprobado, bloquear cambio directo por A o vetar ARCO: incompatibles con RN-06/08/13/18.
- Completar derivación profesional sin resumen aprobado, mostrar adendas posteriores sin nueva autorización, unir identidades por contacto, exigir CURP universal, cancelar futuras por suspensión automáticamente o reinicializar demo sin autorización separada: incompatibles con RN-04/15/16/22/23/28.
- Asignar automáticamente dueños legacy inciertos, borrar duplicados o trasladar agenda/espera para facilitar la migración: sin aprobación y contrarios al enfoque conservador propuesto.

## Fuentes vigentes y evidencia histórica

[README](../../README.md) es la entrada, [AGENTS](../../AGENTS.md) contiene instrucciones operativas y [arquitectura](../architecture.md) describe la implementación. Las [notas de abril](../archive/notes-2026-04-13.md) son historia, no requisitos. El [inventario documental](../documentation-audit.md) explica traslados, correcciones e instrucciones sustituidas.

Las guías de [integridad](../clinical-data-integrity.md), [autenticación](../authentication-security.md), [fundamentos 003](../clinical-episodes-foundation.md) y su [validación histórica](../clinical-episodes-validation.md) conservan evidencia y procedimientos pertinentes. No trasladar resultados o conteos npm antiguos a una validación nueva. #7 restringió el backoffice; #8 no activó permisos por episodio. La edición versionada actual de notas aún no cumple el objetivo de adendas RN-23.

### Agenda y continuidad clínica individual

**Aprobado por el propietario el 3 de diciembre de 2026.** El primer corte es el fundamento de agenda del hito 4.1 para datos ficticios. El contrato de implementación y su evidencia se registran por separado. [Contrato](../stage2a-identity-directory-intake.md#agenda-individual-por-episodio) · [Roadmap](roadmap.md#hito-4--continuidad-clínica-individual)

1. **Consentimiento inicial continuado.** Autoriza expresamente la primera consulta y las sesiones posteriores del mismo episodio con su responsable. Se registra una sola aceptación inicial de tratamiento con evidencia exacta y prospectiva, distinta del acuerdo bilateral, consentimiento de admisión, validación y suficiencia profesional y activación. El texto limitado `fictional-first-consultation-v1` conserva el alcance aceptado. Los escenarios nuevos usan datos ficticios regenerados.
2. **Conservación de agenda.** El MVP individual incluye reservas, cancelaciones, reprogramaciones, recurrencias semanales y rangos, edición de una o varias ocurrencias futuras, espera manual con prioridad y elección profesional, citas canceladas visibles junto a nuevas reservas, disponibilidad y excepciones, inasistencias, historial, recordatorios e indicadores y políticas administrativas. Evolucionar las citas por episodio y reutilizar el calendario existente. La entrega de cada capacidad tiene alcance propio.
3. **Cancelación, reprogramación y futuras.** La cancelación propia del paciente o del responsable conserva la cita y libera el turno, con actor y transición registrados. Puede reservarse de nuevo la primera consulta en el mismo episodio. La futura reprogramación conservará el ID de la cita y registrará los valores anteriores. Retirar el consentimiento o terminar el vínculo resuelve las futuras de su ámbito sin aprobación adicional y sin penalización automática. Revocar admisión deniega actos dependientes e identifica futuras por resolver. En suspensión rige RN-22 y el paciente puede cancelar una reserva futura propia por referencia exacta. Pausa y cierre conservan sus contratos aprobados.
4. **Políticas administrativas posteriores.** Política opcional por profesional, plazo, condiciones de cancelación tardía, inasistencia y reprogramación tardía y condiciones personalizadas. Su aceptación es independiente, por versión inmutable y prospectiva, vinculada a cada reserva. Cancelar o reprogramar por iniciativa profesional carece de penalización para el paciente. Excepciones atribuidas, regularización declarada y advertencias de pendientes conservan la decisión de reserva. El MVP excluye el bloqueo automático de reservas, procesamiento de pagos, facturación, saldos, verificación bancaria y cobros automáticos. Una condición administrativa carece de efectos sobre el estado clínico de asistencia.
5. **Tiempo de agenda.** Conservar la zona IANA aplicable y un inicio inequívoco validado por el servidor, con presentación coherente y transiciones calculadas por el servidor. Para políticas futuras, el límite exacto es oportuno. Se usa tiempo transcurrido real y la recepción válida en servidor, sin penalizar por espera interna de bloqueos. Tratar explícitamente horas ambiguas o inexistentes y conservar la referencia histórica.
6. **Secuencia del MVP.** Fundamento de agenda y continuidad, expediente por sesión, consolidación de prestaciones de agenda, políticas administrativas, ciclo de tratamiento y seguimiento. Los resultados pueden agruparse según sus dependencias. La publicación del MVP individual requiere incorporar las prestaciones aprobadas de agenda y políticas administrativas.

Pendientes antes de uso real: criterios profesionales de suficiencia, consentimiento y encuadre, expediente, acceso y custodia tras revocación, retención y validez de condiciones administrativas y económicas. Adelantar su revisión cuando afecten al contrato o al diseño del expediente.

#### Dirección UX del espacio de atención

**Aprobada por el propietario tras la prueba manual del Draft #93.** En Mis pacientes, Mi atención y la ficha detallada, la presentación se adapta a la etapa del episodio y a las necesidades del actor autorizado. Durante la vinculación, admisión, revisión, consentimiento y activación, el progreso de incorporación ayuda a identificar lo completado y la acción pendiente. Después de activar el tratamiento, ese progreso pasa a una sección contextual de documentos y antecedentes, donde el proceso y sus evidencias siguen consultables según autorización. La primera consulta queda como acontecimiento del historial. Las tarjetas y la ficha dejan de dar protagonismo a los indicadores de incorporación ya completados.

El espacio de trabajo del tratamiento activo debe evolucionar hacia el expediente del episodio. Priorizará próximas citas, sesiones, documentación y acciones pendientes, e incorporará objetivos, tareas y seguimiento a medida que esas capacidades estén disponibles. La presentación y las acciones se diferenciarán entre paciente y profesional. El expediente legacy aporta referencias sobre las necesidades profesionales que el nuevo espacio debe satisfacer. El diseño puede adoptar su propia estructura visual, implementación y arquitectura.

El resumen distingue la próxima consulta, las próximas reservas, la actividad reciente y el historial completo. Cada vista solicitará al servidor únicamente el tramo de historial que necesite, mediante consultas acotadas, paginación y filtros pertinentes. Cada consulta exige autorización vigente y aislamiento por episodio. La experiencia debe seguir siendo profesional, organizada e intuitiva en cada etapa.

La dirección funcional guía cambios transversales en los [resultados previstos del hito 4](roadmap.md#hito-4--continuidad-clínica-individual). El diseño visual definitivo, los patrones de navegación como las pestañas, las cantidades exactas de registros visibles y cualquier nueva autorización clínica requieren decisiones propias.

#### Human Care Clinical

**Dirección APROBADA por el propietario para el Draft #95.** La referencia de la ficha define la composición, navegación, tipografía sans serif y paleta cálida. El recorte de dos hojas define exclusivamente la marca. La segunda iteración aprueba cinco ajustes de presentación.

- **A. Vistas independientes.** El profesional dispone de Resumen, Notas, Citas y Documentos. El paciente dispone de Resumen, Citas y Documentos. La cabecera permanece estable. Las vistas conservan filtros y página durante la atención y usan las lecturas acotadas existentes. El resumen deriva las notas recientes de los estados documentales de la actividad que ya tiene autorizada. La lectura íntegra del texto y las adendas empieza al abrir la documentación de una sesión.
- **B. Composición de la ficha.** La cabecera compacta usa iniciales, el estado disponible y la vinculación. La próxima consulta en ciruela, la última sesión en oliva y la acción de agenda encabezan la ficha profesional. Las reservas, notas recientes y cronología ocupan módulos propios. Durante la incorporación se conserva el siguiente paso pertinente.
- **C. Identidad global.** La interfaz usa la misma escala de fondos cálidos, ciruela y salvia en las superficies públicas, autenticadas y operativas. Los roles, rutas y acciones de cada dominio conservan sus contratos. Los tokens CSS semánticos alimentan Tailwind y los estilos de atención. [Tokens](../../frontend/src/index.css) · [Componentes y estados de atención](../../frontend/src/care.css)
- **D. Interacción.** El indicador de pestañas y la entrada de vista, paneles, diálogos y mensajes usan transiciones breves. La carga refleja una consulta efectiva. El foco es visible, las pestañas permiten moverlo con flechas y activarlas con Enter o Espacio, y la interfaz respeta el movimiento reducido. Al cerrar el editor con cambios pendientes hay una decisión explícita y el contenido clínico se retira al comenzar la salida.
- **E. Marca.** El logotipo horizontal, el símbolo y el favicon comparten la geometría vectorial de las dos hojas ciruela y salvia. El nombre en serif conserva su forma en los SVG sin una fuente externa. Las ubicaciones vigentes usan el mismo componente de marca. [Horizontal](../../frontend/public/brand/psicopanel.svg) · [Símbolo](../../frontend/public/brand/psicopanel-symbol.svg) · [Favicon](../../frontend/public/favicon.svg)

La primera iteración llevaba a secciones dentro de una página y aplicaba la paleta a la atención. La segunda mantiene el contexto al cambiar de vista, separa las notas de la cronología y extiende la identidad visual a la aplicación. La personalización permanece para evaluación en 4.5. [Primera iteración](../evidence/human-care-clinical/ficha-profesional-escritorio.png) · [Ficha actual](../evidence/human-care-clinical-v2/resumen-profesional-escritorio.png) · [Guía de la demo](../development.md#demo-del-expediente-activo)

**Refinamiento final de 4.2 aprobado.** La cabecera de ambas fichas reúne iniciales, nombre, estado real con icono y fecha de vinculación. El detalle activo del episodio seleccionado presenta su activación real, duración y modalidad. Gestionar atención conserva su acceso contextual. La iconografía Lucide distingue mejor las secciones, las citas y los metadatos. [Contrato del expediente activo](../stage2a-identity-directory-intake.md#expediente-activo-de-sesión-por-episodio) · [Cabecera refinada](../evidence/expediente-cabecera/cabecera-profesional-escritorio.png)

**Distribución adaptable aprobada para 4.2.** Los espacios de trabajo de ficha, agenda, vinculaciones, listados y backoffice ocupan el ancho útil con márgenes compartidos de 16 a 32 px. Inicio, Mis pacientes, Mi atención y Directorio adaptan las columnas al espacio disponible. Las tarjetas de identidad limitan su ancho cuando hay pocos resultados, agrupan nombre y estado junto a un avatar de iniciales que podrá alojar una foto, y diferencian las fechas de la documentación pendiente, visible para el profesional autorizado. Los perfiles, formularios extensos, documentos y el editor conservan medidas de lectura o escritura. La bienvenida y la autenticación mantienen el contenido centrado. En ambas fichas, Episodio actual y Modalidad se alinean con la identidad, y Gestionar atención se abre desde Documentos. Esta distribución establece la base común de las pantallas actuales y su evolución visual continúa por hito. [Patrones compartidos](../../frontend/src/index.css) · [Estilos de atención](../../frontend/src/care.css)

**Propuestas para evaluación posterior.** La consolidación de agenda evaluará la frecuencia terapéutica configurable de cada episodio, independiente de la recurrencia de reservas y de las sesiones realizadas. En 4.5 se evaluarán las fotografías opcionales y su relación con Mi cuenta, Configuración y apariencia. [Roadmap](roadmap.md#hito-4--continuidad-clínica-individual) · [Experiencia de los perfiles](roadmap.md#experiencia-de-los-perfiles)

### Consolidación funcional de Agenda

**Aprobadas por el propietario para el MVP individual.** El [contrato del bloque 1](../stage2a-identity-directory-intake.md#consolidación-de-agenda--bloque-1) registra su implementación en ensayo ficticio.

| Decisión | Alcance aprobado |
| --- | --- |
| A. Reprogramación | El responsable modifica directamente una cita autorizada. Conserva el identificador y la historia. Confirma el destino y libera el turno anterior en la misma transacción. El paciente conserva su cancelación propia. Las solicitudes de reprogramación iniciadas por pacientes quedan para evaluación posterior. |
| B. Recurrencias | El bloque 2 contempla series cada N semanas con fecha final, vista previa y confirmación conjunta. Se puede editar una ocurrencia o las futuras correspondientes. Un conflicto impide confirmar una serie parcial. La recurrencia mensual civil es independiente de la de cada cuatro semanas. |
| C. Espera | El bloque 2 contempla lista manual por atención autorizada, con orden y prioridad explícitos. El primer lugar puede sugerirse y el profesional decide la asignación. Se exigen las precondiciones clínicas. |
| D. Inasistencia | Resultado independiente de cancelación y sesión completada. Registro explícito del profesional y corrección controlada e histórica. Carece de efectos clínicos y económicos automáticos. |
| E. Frecuencia terapéutica | El bloque 2 contempla frecuencia opcional por episodio, registrada por el responsable, visible para ambos actores y con historial. Se distingue de las recurrencias y las sesiones realizadas. |
| F. Zona horaria | El titular configura una zona IANA. Tras una advertencia, los bloques y excepciones conservan sus fechas y horas civiles. Un cambio que deje citas sin cobertura se rechaza atómicamente y muestra los conflictos autorizados. Las citas conservan su instante y zona original. Se registra el actor y momento del cambio. El paciente puede ver una referencia local fiable. |
| G. Inicio y Agenda | Inicio evoluciona como centro de trabajo por audiencia y Agenda como calendario operativo durante cada incremento funcional. La revisión integral y la retirada selectiva se coordinan con 4.5. |
| H. Entrega | Este bloque cubre zona, disponibilidad, reprogramación, inasistencias y las superficies de Agenda e Inicio pertinentes. El segundo bloque requiere el cierre y evaluación del primero. |

#### Refinamientos de Agenda aprobados para el Draft #96

- **A. Distribución.** Vista amplia **B** predeterminada. Cabecera compacta, acciones e indicadores sobre el calendario de ancho completo, con citas debajo. Espacio de trabajo **A** disponible en la demo como alternativa temporal cuando cabe el calendario con el panel contextual. Ambas usan la misma selección, filtros, calendario, listado y autorización. En pantallas estrechas se presentan en vertical.
- **B. Indicadores.** Programadas, Completadas y Por resolver priorizan el período visible de la Agenda por atención. Se conserva el filtro de asistencia pendiente, cancelaciones e inasistencias. Los indicadores de agenda anterior tienen su propio acceso.
- **C. Citas registradas.** Priorizar nombre, horario, estado, Ver ficha y el menú de acciones autorizadas. Conservar los filtros al volver desde la ficha.
- **D. Zona horaria.** El selector separa la zona vigente, la búsqueda y la nueva selección. Ante un rechazo conserva la configuración actual y permite consultar las citas afectadas que estén autorizadas.
- **E. Asistencia.** Usar acciones explícitas para marcar o corregir estados. La cronología conserva los cambios sin sustituir el estado vigente.
- **F. Identificación.** Presentar nombre e iniciales del participante autorizado. La identificación estable para distinguir homónimos y las fotografías siguen en evaluación para 4.5. Las acciones se resuelven por las referencias del episodio y la cita.

En 4.5 se evaluarán las opciones Vista amplia, Espacio de trabajo y Automática como preferencia personal de Agenda. El control temporal de este bloque vive en memoria.

#### Consolidación UX de Agenda e Inicio aprobada para el Draft #96

- **A. Agendar cita.** El profesional selecciona al paciente mediante el identificador autorizado de la atención. Agendar y reprogramar comparten el calendario integrado y la cuadrícula de horas confirmadas, con zona, tipo y duración cuando corresponden.
- **B. Agenda.** La vista amplia conserva la prioridad. La fecha se elige en el calendario y se puede retirar al pulsar nuevamente el día o quitar su etiqueta.
- **C. Configurar agenda.** La zona horaria, la disponibilidad semanal, las excepciones y el diseño se agrupan en un solo acceso. Se denomina Vista con panel lateral a la alternativa temporal. Sus componentes y lectores se comparten con Vista amplia.
- **D. Indicadores y filtros.** Seleccionar varios estados muestra sus alternativas. La fecha y demás criterios independientes se aplican conjuntamente. Las etiquetas permiten reconocer y retirar los filtros.
- **E. Paginación.** El listado usa el conjunto autorizado del período y mantiene el calendario y sus totales independientes de la página que se muestra.
- **F. Agenda anterior.** Las capacidades activas tienen un acceso secundario. La disponibilidad y las excepciones permanecen en Configurar agenda.
- **G. Inicio.** El profesional dispone de agenda de hoy, documentación por atender, próximas consultas y accesos directos. El paciente ve sus próximas consultas y accesos a Mi atención y Mis citas.

La personalización persistente y el diseño de Inicio y Agenda se evaluarán en 4.5. La lista de espera por episodio corresponde al bloque 2.

#### Refinamientos de cierre aprobados del bloque 1

| Decisión | Alcance en el Draft #96 |
| --- | --- |
| A. Estados secundarios | Pendientes de asistencia, Canceladas e Inasistencias quedan visibles como filtros compactos y comparten la selección OR con las tarjetas principales. |
| B. Configuración | Un diálogo navega entre configuración, zona, horarios y excepciones. Volver conserva los borradores durante la navegación en Agenda. El guardado vuelve a configuración y un conflicto puede llevar a la cita. Las dos vistas tienen representaciones esquemáticas. |
| C. Disponibilidad | La edición semanal muestra días, bloques y zona vigente. Excepciones ofrece bloquear un día, bloquear un período o establecer un horario especial con las operaciones vigentes. |
| D. Mis citas | Diseño de vista permite elegir temporalmente ambas distribuciones con el mismo calendario. Inicio abre el período de la próxima reserva conocida con el día sin filtrar. |
| E. Cabeceras | Inicio, Agenda, Mis citas, Mis pacientes y Mi atención comparten composición y conservan sus acciones propias. |
| F. Mi atención | Próximas citas por atención tiene un acceso secundario. Gestionar atención distingue entrevista, tratamiento y vinculación. El retiro general sigue accesible para consentimientos sin una ficha ordinaria disponible. |
| G. Inicio paciente | La próxima consulta es el módulo principal. Las otras citas y los accesos propios tienen espacios diferenciados. La actividad anterior se consulta en una vista secundaria. |
| H. Evolución | El bloque 2 conserva series, espera operativa y frecuencia. 4.3 desarrolla el ciclo de vida y Mi atención. 4.4 amplía el seguimiento autorizado y 4.5 evalúa preferencias persistentes y armonización. [Planificación vigente](roadmap.md#planificación-vigente-por-hitos-funcionales) |

### Agenda — Bloque 2, alcance aprobado

El propietario autorizó un único Draft para ensayos ficticios aislados tras el cierre de #96. Complementa las decisiones de consolidación de Agenda con las siguientes precisiones.

- **Recurrencias.** Seguimientos en tratamiento activo, con primera consulta completada. Cada N semanas en la zona IANA del responsable, hasta 52 citas en los próximos 12 meses. Se revisan fechas, horas y conflictos antes de confirmar el conjunto. Se puede reprogramar o cancelar una cita o esa cita y las siguientes pendientes y futuras. Se conservan los UUID, la historia y las citas protegidas. La recurrencia mensual civil queda fuera.
- **Espera manual.** Cada entrada identifica profesional, episodio e instante del turno. Admite primeras consultas y seguimientos elegibles. El profesional decide la prioridad y la asignación. La nueva reserva y el cumplimiento se confirman juntos. La existencia de una entrada conserva historia y exige revalidar autorización, precondiciones y cobertura para asignarla.
- **Frecuencia.** Es opcional, estructurada, atribuida y trazable. El profesional actualiza el valor, y el paciente autorizado consulta el vigente de su propia atención. Las fichas distinguen la frecuencia terapéutica, las reservas programadas y las sesiones realizadas. La frecuencia mensual expresa una pauta clínica independiente de las series. El cambio de frecuencia carece de efectos automáticos sobre citas, riesgo, tratamiento y obligaciones económicas.
- **Human Care Clinical.** Sistema de diseño transversal vigente. Incluye tipografía, iconografía, jerarquía, estados, formularios, diálogos, accesibilidad y adaptación, conforme a las implementaciones aceptadas de #95 y #96. La espera forma parte de Agenda y puede ofrecer un acceso contextual desde Inicio profesional cuando hay turnos disponibles con espera elegible.

[Contrato del Draft](../stage2a-identity-directory-intake.md#consolidación-de-agenda--bloque-2) · [Cierre de #96](../project-checkpoint.md#estado-y-uso)

### Expediente clínico por episodio — Hito 4.2

**A–F APROBADAS por el propietario.** A–E fijan la dirección y el alcance de 4.2. Su implementación y verificación requieren un encargo específico. Las letras identifican las decisiones de este encargo.

**A. Estructura clínica flexible.** La plantilla inicial contiene cuatro campos narrativos: **Evolución del paciente**, **Intervenciones realizadas**, **Observaciones clínicas** y **Plan de continuidad**. El 7 de diciembre de 2026 el propietario aprobó retirar el campo independiente de motivo o enfoque a partir de una consulta profesional que comunicó al equipo. Las intervenciones registran los aspectos efectivamente abordados, incluidos los temas emergentes. La aportación orienta la plantilla y quedan pendientes las validaciones profesionales y jurídicas aplicables. El primer corte admite distintas corrientes psicológicas, sin formato SOAP obligatorio ni editor avanzado de plantillas. La obligatoriedad clínica de los campos y los mínimos documentales quedan pendientes de validación profesional y jurídica. El plan narrativo tiene una función propia y los objetivos y tareas por episodio se entregarán posteriormente.

**B. Documentación por sesión.** Una nota principal por sesión efectivamente realizada, vinculada al episodio y a la identidad estable de la cita completada, con autoría, pertenencia y procedencia. Se reutiliza la cita si satisface identidad e integridad. El recorrido distingue sesión pendiente de documentar, borrador, finalización explícita sobre el contenido y la revisión exactos, nota finalizada inmutable y adendas vinculadas al original con autor, fecha y motivo. Las sesiones y reservas pueden continuar con documentación pendiente. Los indicadores son exclusivos del profesional autorizado. Los originales privados anteriores conservan su estado y procedencia, sin finalización automática conforme a RN-23.

**C. Concurrencia y guardado.** El primer corte guarda explícitamente en servidor con revisión esperada, detecta cambios pendientes y gestiona errores de forma segura. Ante un conflicto, preserva lo ya confirmado, comunica el conflicto y permite recuperar y revisar la versión vigente por una operación autorizada. Todo reintento sobre otra revisión exige decisión del profesional. Los cambios sin guardar pueden conservarse temporalmente en memoria mientras la sesión siga autorizada. El almacenamiento clínico persistente en el cliente queda fuera del alcance. El autoguardado podrá evaluarse después. Las revisiones de trabajo, los borradores y la documentación incorporada se distinguen. D10.1 exige evitar la conservación indefinida del texto descartado no incorporable. El mecanismo y la política diferenciada requieren diseño y validación, con plazos y purgas automáticas fuera de este acuerdo. [D10.1](#precisiones-aprobadas-d091-y-d101--pausa-reanudación-y-cierre-documental)

**D. Privacidad y archivo profesional.** El primer corte cubre documentación y adendas privadas durante tratamiento activo autorizado. Notas, borradores, adendas e indicadores carecen de entrega automática al paciente. El paciente conserva sus citas, historial propio, documentos y demás contenidos expresamente autorizados. Vinculación, acreditación, procedencia e identidad global son insuficientes para conceder lectura clínica por sí solas. El archivo profesional de episodios propios y las adendas a notas propias tras el cierre permanecen aprobados conforme a RN-10 y RN-23. Su implementación se coordina con el ciclo 4.3 y con las validaciones de custodia y acceso. Se conservan las restricciones de pausa, revocación, suspensión, desvinculación, cierre, autoría y aislamiento. La excepción de SQL 025 tras revocar la admisión sigue limitada a citas futuras pendientes de resolución. Publicación automática, intercambio general de expedientes y acceso clínico del backoffice quedan fuera del alcance.

**E. Ficha de atención por etapa y actor.** Desde 4.2 evolucionan las tarjetas de Mis pacientes y Mi atención y la ficha detallada. Durante la incorporación muestran progreso y siguiente acción pertinente. Tras la activación autorizada muestran un espacio de tratamiento contextual que prioriza próxima consulta y pendientes. Separan próximas reservas, actividad reciente e historial. Incorporan documentación por sesión conforme a la autorización del actor, trasladan la incorporación completada a documentos y antecedentes consultables y conservan la primera consulta como acontecimiento del historial. El historial solicita tramos acotados mediante paginación y filtros de servidor, con autorización vigente, aislamiento, estados parciales, errores y descarte de respuestas obsoletas. Los objetivos y las tareas se mostrarán cuando estén implementados. La dirección permite elegir distribución, pestañas y tamaño de los tramos según las necesidades del recorrido. El expediente legacy sirve de referencia funcional y la implementación de 4.2 puede adoptar su propio modelo. El 7 de diciembre de 2026 el propietario precisó que las tarjetas de Mis pacientes y el resumen de la ficha profesional muestran la primera reserva futura pendiente y el tiempo desde la última sesión completada del episodio, con la fecha exacta como referencia. La fecha de agenda determina la realización de la sesión. [Dirección UX](#dirección-ux-del-espacio-de-atención)

**F. Mantenimiento previo.** Corregir ambas alertas de Dependabot antes de iniciar la implementación clínica de 4.2. El mantenimiento se limita a las dependencias afectadas y a la verificación proporcional del delta. [#30](https://github.com/japh113/plataformaPsicologia/security/dependabot/30) · [#31](https://github.com/japh113/plataformaPsicologia/security/dependabot/31)

#### Precisiones aprobadas para el cierre de 4.2

- **Exclusividad individual.** Un paciente y un mismo profesional responsable pueden tener un solo episodio individual vigente, activo o pausado, incluso si existen distintos acuerdos de vinculación. Cada profesional puede atender al mismo paciente en un episodio independiente con su propia autorización. Retiro, revocación, suspensión y desvinculación afectan la autorización. La reserva de la pareja clínica termina con el cierre definitivo del episodio. AB-34 conserva el alcance pendiente de otras coexistencias y mecanismos. [Contrato técnico](../stage2a-identity-directory-intake.md#exclusividad-individual-en-el-cierre-de-42)
- **Continuidad.** Las necesidades emergentes se atienden en el tratamiento vigente. En 4.3 se concretarán pausa, reanudación, cierre, archivo y una nueva atención tras finalizar. En 4.4 se diseñará incorporar, modificar, seguir, completar y sustituir objetivos con historia trazable y evaluación por el profesional responsable según RN-26 y RN-72.
- **Indicadores y tarjetas.** Mis pacientes combina la búsqueda por nombre con un filtro por categoría. Todos los criterios deben coincidir en un mismo episodio. Cada indicador cuenta filas de atención autorizadas que cumplen los criterios de las otras categorías, con una sola fila por acuerdo y sin completar valores desconocidos. Los tres indicadores ocupan el ancho útil y usan degradados discretos. Las tarjetas conservan iniciales y fechas sobre superficies neutras, con acentos para citas, estado y documentación autorizada.
- **Exploradores clínicos.** Notas agrupa por mes los resultados de cada página y combina período y estado documental. Citas separa reservas e historial y permite navegar por mes o consultar el historial completo. Ambos reutilizan filtros, orden y cursores del servidor. Los expedientes anteriores siguen accesibles en un panel secundario cuando hay registros autorizados.
- **Directorio.** El Directorio centra sus filtros y resultados con una rejilla adaptable y márgenes proporcionados. [Patrones compartidos](../../frontend/src/index.css)
- **Riesgo y diferenciación clínica.** En 4.4 se recuperará la valoración privada de riesgo por episodio con autoría, fecha, vigencia, historial, filtros y un indicador contextual. «No evaluado» y «Sin riesgo identificado» son estados distintos. La valoración exige evaluación profesional y las validaciones clínicas pendientes. Inasistencias, documentación y reservas mantienen su significado operativo. También se evaluará un resumen terapéutico opcional que pueda evolucionar dentro del episodio, con diseño propio de edición, historia, autoría, audiencia y alcance de búsqueda. Identidad personal, motivo inicial, resumen, objetivos y riesgo cumplen funciones distintas. En 4.5 se evaluarán las fotografías opcionales y una referencia estable de identificación para distinguir homónimos con exposición mínima de datos personales.

#### Validaciones externas del expediente

México es la referencia inicial. Sigue pendiente el contraste con profesionales sobre la estructura de la nota y el contenido clínico mínimo. La evaluación especializada debe cubrir identificación, autoría y firma, conservación de documentación incorporada y conservación diferenciada de borradores, custodia y responsabilidades, acceso profesional histórico y derechos del paciente y sus procedimientos de acceso. La revisión preliminar identifica el expediente clínico de la NOM-004-SSA3-2012, la posible aplicabilidad de la NOM-024-SSA3-2012 y la legislación de protección de datos personales. La finalización explícita es un acto del producto cuya suficiencia jurídica como firma sigue pendiente de evaluación. El cumplimiento normativo y la habilitación para operación real requieren su propia validación. [NOM-004-SSA3-2012](https://dof.gob.mx/normasOficiales/4909/SALUD/SALUD.html) · [NOM-024-SSA3-2012](https://sidof.segob.gob.mx/notas/5280847) · [Ley Federal de Protección de Datos Personales en Posesión de los Particulares](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf)
