# Roadmap de producto y arquitectura

Estado de integración y verificación en el [checkpoint](../project-checkpoint.md). El [registro de decisiones](decisions.md#mvp-individual-y-evolución-incremental) fija el alcance aprobado del primer MVP.

## Planificación vigente por hitos funcionales

**Estrategia C y secuencia intercalada APROBADAS.** Cada retirada selectiva del runtime requiere alcance propio, revisión de consumidores y pruebas. Se conservan la infraestructura compartida, AB-23 y las barreras del fallback para capacidades activas.

| Hito | Estado y resultado | Dependencias principales |
| --- | --- | --- |
| 1. Admisión individual por episodio | **Integrado y verificado en ensayo ficticio.** Recorrido único con dos modalidades de entrevista. | 013–017, ADR-029/031 y RN-59–61. |
| 2. Primera consulta individual ficticia y segura | **Integrado y verificado en ensayo ficticio.** Activación tras entrevista validada, suficiencia expresa y consentimiento de tratamiento. Cita y original profesional privado. | 018/019, garantías de agenda y [recorrido unificado 021/022](../stage2a-identity-directory-intake.md#diseño-propuesto-del-recorrido-unificado-de-atención). |
| 3. Acreditación, directorio optativo y solicitudes públicas | **Integrado y verificado en ensayo ficticio.** Acreditación manual, perfil profesional publicado por elección y solicitud pública individual hasta el acuerdo bilateral. | Elegibilidad 023, directorio #29 y vía individual 024 de #31. Validación profesional y jurídica antes de uso real. |
| 4. Continuidad clínica individual | **4.1 y 4.2 integrados, verificados y cerrados para ensayos ficticios. Agenda bloque 1 en revisión.** | #30/#32/#34/#35/#39/#41, reglas de agenda y contratos de episodio. |
| 5. Preparación para operación real | **Pendiente.** Requisitos clínicos, profesionales, jurídicos, técnicos y operativos para piloto y producción por entorno y superficie. | #28/#36/#37, integridad, transporte verificado, privacidad, retención, restauración, proveedores, incidentes y evidencia operativa. Adelantar la validación externa que pueda cambiar el expediente, el consentimiento o la documentación clínica. |

El [PR #94](https://github.com/japh113/plataformaPsicologia/pull/94) integró la consolidación de 4.1 y el mantenimiento focalizado de las dos dependencias. El propietario autorizó el incremento 4.2 el 7 de diciembre de 2026.

### Hito 4 — Continuidad clínica individual

| Resultado | Alcance de referencia |
| --- | --- |
| **4.1. Continuidad de sesiones e historial** | [#93 integrado](https://github.com/japh113/plataformaPsicologia/pull/93) con SQL 025 para ensayo ficticio aislado. Incluye consentimiento inicial continuado, citas posteriores por episodio, cancelaciones e historial propio, y arbitraje transaccional con agenda y disponibilidad legacy. Prueba manual favorable, dos P2 resueltos y reauditados, [CI 7/7](https://github.com/japh113/plataformaPsicologia/actions/runs/47551346264) y [análisis CodeQL 3/3](https://github.com/japh113/plataformaPsicologia/actions/runs/47551345891) en el primer intento. [SHA y árbol de integración](../project-checkpoint.md#estado-y-uso). La zona se aborda en Agenda bloque 1 y el historial escaló en 4.2. Sigue pendiente medir la contención para operación habitual. |
| **4.2. Expediente clínico, notas finales y adendas** | [Dirección y alcance aprobados](decisions.md#expediente-clínico-por-episodio--hito-42). Documentación privada de sesión durante tratamiento activo autorizado, con estructura narrativa de cuatro campos, guardado explícito por revisión, finalización inmutable y adendas. Fichas por etapa y actor, historial acotado con paginación y filtros de servidor. El resumen profesional incluye próxima consulta y tiempo desde la última sesión. El cierre incorpora la exclusividad individual vigente, la preparación condicionada al episodio actual, indicadores y filtros rápidos de Mis pacientes y el Directorio centrado. [#95 integrado](https://github.com/japh113/plataformaPsicologia/pull/95) cierra 4.2 para ensayos ficticios con aceptación del propietario, P2 y P3 resueltos y dictamen **APTO PARA INTEGRACIÓN**. Main `f0cfed75b59c492bc5c031cb89cae36b5cf19313`, árbol `d8122563037eca631b2e816493b194abaf59ae85`. [CI de main 7/7](https://github.com/japh113/plataformaPsicologia/actions/runs/48697411931) · [CodeQL de main 3/3](https://github.com/japh113/plataformaPsicologia/actions/runs/48697410443) |
| **Consolidación de Agenda · Bloque 1** | [Decisiones A–H aprobadas](decisions.md#consolidación-funcional-de-agenda). Zona IANA por profesional, disponibilidad y excepciones, reprogramación con identidad estable, inasistencia y corrección, Agenda por episodio e Inicio contextual. [Contrato y evaluación](../stage2a-identity-directory-intake.md#consolidación-de-agenda--bloque-1). |
| **Consolidación de Agenda · Bloque 2** | Pendiente del cierre y evaluación del bloque 1. Recurrencias cada N semanas, edición de ocurrencias y series, espera manual por atención, frecuencia terapéutica por episodio e indicadores y consumidores asociados. |
| **Políticas administrativas** | Incorporar las condiciones aplicables y las situaciones pendientes en el contexto de cada reserva. Las políticas son opcionales, prospectivas y separadas de la asistencia y del consentimiento clínico. |
| **4.3. Pausa, reanudación y cierre seguro** | Adaptar la presentación y las acciones a pausa, reanudación y cierre. Conservar la resolución de citas futuras y borradores, la historia y las garantías de ADR-031. Coordinar el archivo profesional y las adendas históricas propias con las validaciones de custodia y acceso de RN-10/23. Precisar las acciones y confirmaciones de revocación de entrevista, retiro del consentimiento y terminación de vínculo. Definir una nueva atención individual con el mismo profesional tras finalizar el episodio anterior. El paciente conserva su derecho de retirada de consentimiento sin aprobación profesional. |
| **4.4. Objetivos, tareas y seguimiento terapéutico** | Incorporar objetivos generales y específicos trazables, tareas y seguimiento según RN-26/72. Recuperar la valoración privada de riesgo durante tratamiento, con autoría, fecha, historial, filtros e indicador interactivo. Evaluar un resumen terapéutico opcional por episodio para diferenciar casos, con edición y búsqueda autorizadas. El diseño de datos, la vigencia de valoraciones y las validaciones clínicas siguen pendientes. |
| **4.5. Consolidación funcional, UX y retirada selectiva de legacy** | Evaluar fotos, identificación estable para distinguir homónimos, Mi cuenta, configuración y temas. Evaluar Vista amplia, Vista con panel lateral y Automática como preferencia personal de Agenda. Revisar la personalización y la composición de Inicio y Agenda. Retirar superficies con sustitutas definitivas y autorización específica, con revisión de sus consumidores y garantías activas. |

La [dirección Human Care Clinical](decisions.md#human-care-clinical) se integró en #95 a Mis pacientes, Mi atención, ambas fichas y el editor de sesión, con vistas separadas e identidad compartida en la aplicación. La armonización visual acompaña la interfaz vigente. Inicio y Agenda evolucionan durante cada bloque funcional. La revisión integral de Inicio y la retirada selectiva se coordinan con 4.5. Para evaluar en **4.5** quedan la apariencia por usuario, los temas alternativos, el modo oscuro, la preferencia del sistema, la persistencia segura de preferencias visuales no clínicas y la validación de contraste y accesibilidad por tema. El número de temas y su implementación requieren una decisión posterior.

La frecuencia terapéutica del **bloque 2** será opcional, con historial y visibilidad para ambos actores. La frecuencia acordada, las reservas programadas y las sesiones efectivamente realizadas se proyectarán por separado.

La tabla sigue el [orden aprobado del MVP](decisions.md#agenda-y-continuidad-clínica-individual). La [dirección UX acordada](decisions.md#dirección-ux-del-espacio-de-atención) se aplica desde 4.2 y acompaña cada entrega. El hito 4.5 consolida las mejoras realizadas durante el recorrido. Cada incremento requiere su propia aprobación de alcance.

Arquitectura, rendimiento y retirada selectiva pueden avanzar transversalmente con una necesidad concreta y dentro del alcance aprobado. Los resultados pueden agruparse en un mismo PR. El orden detallado puede ajustarse con dependencias justificadas y las aprobaciones pertinentes. Consultar las [observaciones técnicas](../architecture.md#evolución-incremental-y-medición).

### Posterior al MVP individual

Tratamiento de pareja, derivaciones y cambios complejos de profesional, invitaciones sin cuenta, QR y enlaces seguros, confirmación avanzada de asistencia (#81), ampliaciones de agenda por encima del alcance aprobado del MVP, reputación y funciones de red, y las demás ampliaciones previstas. ADR-030 y las demás decisiones aprobadas mantienen sus garantías y dependencias. La priorización conserva estas capacidades en el roadmap.

### Experiencia de los perfiles

La revisión estratégica propone mejorar el perfil privado profesional a partir de la cabecera, edición por sección y vista previa ya integradas. La mejora del perfil del paciente debe separar información personal, gestión de cuenta, contactos verificados e información clínica por episodio. La identidad global carece de efectos sobre la autorización clínica por sí sola.

Mostrar las acciones pendientes y quién puede realizarlas. Contextualizar notificaciones y conservar consistencia inmediata de la visibilidad de información sensible tras confirmar una mutación. Aplicar los patrones de identidad visual, accesibilidad y uso móvil acordados en [AGENTS](../../AGENTS.md#calidad-visual-usabilidad-y-experiencia-de-usuario).

En **4.5**, evaluar la edición de perfil y las fotografías opcionales de paciente y profesional junto con Mi cuenta, Configuración y apariencia. El alcance a evaluar comprende carga, recorte, optimización, sustitución, eliminación e iniciales como alternativa en las cabeceras, fichas y tarjetas autorizadas. El diseño deberá cubrir límites de formato y tamaño, tratamiento seguro, retiro de metadatos, acceso y revocación, conservación, eliminación y costos. Separar la cuenta del expediente y la foto privada profesional de su publicación voluntaria en el directorio. La foto del paciente permanece privada y su uso es opcional para recibir atención.

### Observaciones pendientes de continuidad clínica

Las observaciones de la revisión manual de #86 se incorporan en los resultados de 4.1–4.5. Entre los criterios de diseño siguen la conveniencia de continuar un episodio existente y las condiciones para preparar otra atención con un episodio activo. Reprogramación e inasistencias se especifican según su propio alcance y los contratos de agenda de 2B/2D.

### Desarrollo aislado frente a habilitación

Los recorridos de ensayo usan cuentas ficticias, entrega simulada y configuración aislada. El [contrato de primera consulta](../stage2a-identity-directory-intake.md#primera-consulta-individual-ficticia-por-episodio) aplica consentimiento de tratamiento separado y admite citas disjuntas el mismo día para episodios y profesionales distintos. Puede verificarse sin directorio, proveedores reales o recuperación excepcional. La publicación exige elegibilidad vigente y decisión del profesional.

Antes de un piloto con datos reales se verifican los requisitos clínicos, profesionales, jurídicos y de seguridad de la capacidad y del entorno, incluidos #32/#34 donde exista concurrencia clínica y #36/#37. Los requisitos que puedan cambiar el diseño del expediente se revisan desde 4.2. [Validaciones externas del expediente](decisions.md#validaciones-externas-del-expediente)

<a name="matriz-de-los-13-issues-abiertos"></a>

## Matriz de Issues abiertos

GitHub confirmó **15 Issues abiertos** el 7 de diciembre de 2026. #29 y #88 están cerrados como completados. La matriz registra el alcance pendiente y el avance verificable de cada Issue abierto.

| Issue y objetivo | Avances integrados | Pendiente real y coordinación |
| --- | --- | --- |
| [#28](https://github.com/japh113/plataformaPsicologia/issues/28) Acreditación | Acreditación manual ficticia D1/D2/023 en #87. | Validación profesional y jurídica real por credencial, vigencia, evidencia y comunicación. Hito 5. |
| [#30](https://github.com/japh113/plataformaPsicologia/issues/30) Episodios y aislamiento | Participantes 008, evaluación denegadora, procedencia 010/011, admisión y primera consulta individual aisladas. 4.1 aporta autorización de agenda y lector mínimo propio por episodio en ensayo ficticio. | Quedan otros dominios, archivo y retirada coordinada del fallback. Coordinar #31/#35/#39/#41 en hito 4. |
| [#31](https://github.com/japh113/plataformaPsicologia/issues/31) Vinculación | Invitación bilateral 013 y solicitud pública individual 024 con acuerdo, cupos, revocación y entrada a admisión. | Parcialmente satisfecho. Otras vías, invitación sin cuenta, vinculación conjunta, condiciones para uso real y activación clínica ordinaria. Coordinar #30/#39/#41. |
| [#32](https://github.com/japh113/plataformaPsicologia/issues/32) Concurrencia clínica | Historia y protecciones acotadas de #27 y 010. | Escrituras obsoletas y conflictos de notas/tareas entre clientes. Coordinar con editores por episodio y #35. |
| [#33](https://github.com/japh113/plataformaPsicologia/issues/33) Regresión browser | Chromium B/C/D2/VIN/ADM/CARE/ACR/D3/REQ, inventario versionado y React montado. | Recorridos adicionales de seguimiento #21 y objetivos por episodio RN-72. |
| [#34](https://github.com/japh113/plataformaPsicologia/issues/34) Agenda atómica | Reglas de hora/duración, historia y cita-nota. 4.1 arbitra reserva, cancelación y cobertura con escritores que compiten en el ensayo aislado. | Reprogramación, series y espera por episodio, medición de contención y validación de operación habitual. |
| [#35](https://github.com/japh113/plataformaPsicologia/issues/35) Notas finales y adendas | Historia/versiones y nacimiento y procedencia 010/011. | 4.2 define autoría, estados, finalización inmutable y adendas privadas durante tratamiento activo. Coordinar concurrencia y audiencia con #32/#39, y archivo profesional con 4.3. Conservación diferenciada sujeta al diseño y a D10.1. |
| [#36](https://github.com/japh113/plataformaPsicologia/issues/36) Operación por entorno | SQL 001–025 en Git, runner explícito 003–025 y ledger. | Compatibilidad, matriz por entorno, restauración y preflight de instalación persistente. La evidencia aislada corresponde a sus propios destinos. |
| [#37](https://github.com/japh113/plataformaPsicologia/issues/37) Operación real | Controles públicos, admisión bcrypt y contratos de CI y seguridad. | Épico de requisitos clínicos, profesionales, jurídicos, técnicos y operativos. TLS PostgreSQL verificado, proxy/réplicas, medios, proveedores y recuperación antes de exposición aplicable. |
| [#38](https://github.com/japh113/plataformaPsicologia/issues/38) Recuperación excepcional | Identidad B/C y recuperación ordinaria. | Corrección excepcional de DOB, duplicados y recuperación. Decisiones por flujo y revisión jurídica, sin fusión automática. |
| [#39](https://github.com/japh113/plataformaPsicologia/issues/39) Privacidad y destinatarios | Inventario #44, ADR-032/010/011, DTO y privacidad acotados en admisión y atención ficticia. 4.1 delimita las proyecciones de agenda. | Quedan la audiencia clínica, el expediente por campo, los materiales y sus destinatarios. Coordinar #30/#35/#41 y preservar la diferencia entre procedencia y audiencia. |
| [#41](https://github.com/japh113/plataformaPsicologia/issues/41) Entrevistas | Modalidades autoadministrada 014 y dirigida 017 ficticias, con asignación, versión, corrección y validación exacta. Precondición backend/DB aplicada en la primera consulta ficticia. | Mínimos clínicos para entorno real, personalización limitada, modalidad de pareja posterior y exigibilidad en cada nueva activación que se autorice. |
| [#80](https://github.com/japh113/plataformaPsicologia/issues/80) Sesión entre pestañas | #79 corrigió mezcla de identidad/credenciales y respuestas tardías. | Carrera residual de disponibilidad aceptada temporalmente en desarrollo. Resolver o reevaluar expresamente antes de uso real. |
| [#81](https://github.com/japh113/plataformaPsicologia/issues/81) Confirmación de asistencia | Reserva directa de la primera consulta ficticia. | Confirmación de asistencia diferida; plazo, avisos y efectos pendientes de diseño. |
| [#83](https://github.com/japh113/plataformaPsicologia/issues/83) QR y enlaces seguros | Vinculación bilateral individual disponible en el ensayo. | Discovery diferido de alternativas accesibles, canal independiente, privacidad y acto expreso. |

## Cómo leer las etapas y secuencias históricas

Las etapas siguientes conservan requisitos y anchors para consumidores existentes. Tablas de bases anteriores, «próximo PR» y resultados son cortes históricos salvo actualización explícita. Estado actual: checkpoint y planificación de arriba. No duplicar aquí cada entrega futura: actualizar resultado/dependencia y enlazar evidencia del contrato correspondiente. La [clasificación documental](../documentation-inventory.md) distingue contratos de evidencia por corte.

## Antecedentes y alcance documental actual

#5 fijó la base de producto; #7 restringió backoffice; #8 integró fundamentos 003 con pruebas/demo aisladas, sin activar permisos por episodio. #9 integró diseño propuesto de identidad/directorio/vinculación. Sus evidencias y autorizaciones históricas no autorizan operaciones nuevas.

Las decisiones ADR-023–028 y RN-41–58 se entregan A→B→C→D. A se integró en #10, B en #11 y C en #12. B incorporó registro adulto/identidad/verificación y barrera AB-23; C, contactos seguros. [Guía B](../patient-identity-verification.md) y [validación histórica B](../patient-identity-validation.md). D1/006 se integró en #17 y D2/007 privado en #18. La entrega independiente D3 se integró en #89.

## Entregas A/B/C integradas — D1/D2/D3

El [plan canónico de entregas](../identity-directory-delivery-plan.md) contiene funcionalidades, dependencias, pruebas, demos y límites intermedios. Las letras no equivalen a etapas: PR B y PR C son partes de 2A, no las etapas 2B/2C.

| Entrega | Alcance | Estado |
| --- | --- | --- |
| A | Decisiones, documentación técnica, reorganización y auditoría de mutaciones legacy | Integrado en #10, 0f2ebba |
| B | Registro adulto/DOB global, básicos, verificación email/SMS y simuladores | Integrado en #11, 5e549f5; 004 y demo validadas aisladamente |
| C | Reautenticación, cambios de contacto y revocación total de sesiones | Integrado en #12, 543442e; 005 y regresiones finales validadas aisladamente |
| D | Perfil, revisión/versiones de credenciales y directorio anónimo, suspensión/rehabilitación | D1/006 integrado en #17; D2 privado/007 integrado en #18; D3 integrado en #89 para ensayo ficticio |

004/005 creadas e integradas, validadas aisladamente; 006/007 privadas integradas en D1/D2, sin instalación habitual acreditada. La barrera legacy rige para cuentas nuevas y existentes; [matriz y pérdidas temporales aprobadas AB-23](../stage2a-legacy-mutations.md) implementadas en B. D no incorpora solicitudes públicas funcionales. Los alcances históricos B/C/D dejan fuera el registro de menores, la activación clínica ordinaria, derivaciones y recuperación excepcional. La vinculación ficticia se incorporó en incrementos posteriores.

## Estado de partida y evidencia

Antecedente de planificación 2A–2E. El estado posterior está en la planificación por hitos y el checkpoint.

| Etapa | Estado al corte | Evidencia y límite |
| --- | --- | --- |
| 0. Docker de desarrollo | Completada para su alcance | PR [#1](https://github.com/japh113/plataformaPsicologia/pull/1), merge `9dbc305`; [README.md](../../README.md), [compose.yaml](../../compose.yaml) y [docker/postgres/init.sh](../../docker/postgres/init.sh). No es despliegue de producción. |
| 1. Integridad, autenticación y dependencias de producción | Completada para su alcance | PR [#2](https://github.com/japh113/plataformaPsicologia/pull/2), merge `6a23ac8`; [#3](https://github.com/japh113/plataformaPsicologia/pull/3), merge `0e8b13f`; [#4](https://github.com/japh113/plataformaPsicologia/pull/4), merge `3a1f0d7`. No certifica el estado de una base desplegada ni elimina deuda de desarrollo/hardening. |
| Documentación de producto | #5/#9/#10 y #19/#24 integrados; decisiones de pareja sin motor implementado | PR [#5](https://github.com/japh113/plataformaPsicologia/pull/5), merge `7380e80`; no implementó etapas 2. |
| 2A–2E | 2A parcial con A/B/C/D1/D2 integrados; D3 y 2B–2E pendientes | #7 integra backoffice y #8 fundamentos 003 con evidencia aislada, sin despliegue ni permisos por episodio. B añade identidad/verificación simulada; C, contactos seguros. Directorio, nuevas vinculaciones y segmentación siguen pendientes. |
| 3. Pruebas y confiabilidad | Pendiente como ampliación; CI integrada y obligatoria | Unitarias/frontend/integración y Chromium B/C/D2 automatizados; cada entrega conserva sus pruebas. [Implementación CI](../ci-implementation.md) y [evidencia D1](../professional-persistence-validation.md), sin certificar producción. |
| 4. Experiencia y refactor gradual | Pendiente | La UI funcional mínima de 2B y 2C se entrega en esas etapas. |
| 5. Preparación para producción | Pendiente | Incluye revisión legal, privacidad, restauración, monitoreo y despliegue. |
| 6. Red estatal/nacional | Visión futura | Reseñas, reputación, filtros avanzados, descubrimiento y funciones de red; directorio básico de vinculación pasa a 2A. |

La corrección de dependencias tras #4 describe ese alcance histórico. #56–#60 integraron correcciones posteriores; el corte remoto del 9 de noviembre registra cero alertas Dependabot abiertas, sin equivaler a un npm audit nuevo ni a ausencia universal de riesgos. Los conteos de vulnerabilidades al final de [authentication-security.md](../authentication-security.md) pertenecen a la evidencia anterior a #4. Tampoco se repiten aquí sus resultados de pruebas como si se hubieran ejecutado hoy.

## Brechas confirmadas contra el repositorio

| Hallazgo y ruta existente | Implicación para el plan |
| --- | --- |
| [schema.sql](../../backend/sql/schema.sql): unicidad legacy por par; [003](../../backend/sql/migrations/003_clinical_episode_foundation.sql): índice por paciente active/paused | 003 garantiza exclusividad de episodios donde esté instalada; la aplicación aún usa vínculos legacy. No deducir que ya controla su autorización ni eliminar duplicados. |
| [auth.permissions.js](../../backend/src/modules/auth/auth.permissions.js): `buildPatientAccessScope` admite relación activa **o** `psychologist_patient_access` | El vínculo heredado puede seguir concediendo acceso sin responsable activo. 2A debe cubrir todas las rutas, no solo el expediente. |
| [patients.service.js](../../backend/src/modules/patients/patients.service.js): `createPatient` deniega ahora el alta unilateral; [auth.service.js](../../backend/src/modules/auth/auth.service.js) deniega request/invite/respond/accept-code antes de DB | AB-23 implementado sin sincronizar, revocar o convertir relaciones anteriores. El primer acuerdo bilateral ficticio está integrado en 013. |
| #8 añade `episode_id` opcional a citas, notas, tareas/objetivos y espera; escritores actuales siguen usando NULL | Falta activación coordinada de atribución y permisos. Una relación nueva puede exponer operación previa si solo se filtra por paciente. |
| `patient_clinical_notes.created_by_user_id` es nullable; [patients.service.js](../../backend/src/modules/patients/patients.service.js) lee/edita notas por paciente y nota | Autor informado al crear no equivale a autorización por autor. Se necesita segmentación y tratamiento de autoría legacy desconocida. |
| `patientSelectColumns` reúne datos globales y tareas; riesgo, contexto y notas profesionales se proyectan por paciente | El aislamiento debe incluir datos globales, metadatos y derivados, no solo la colección de notas. |
| [appointments.service.js](../../backend/src/modules/appointments/appointments.service.js), [availability.service.js](../../backend/src/modules/availability/availability.service.js) y [reminders.service.js](../../backend/src/modules/reminders/reminders.service.js) consultan acceso heredado | Una corrección limitada a `patients` deja rutas laterales de acceso o comportamiento inconsistente. |
| Zona fija en servicios de pacientes/citas y en [001_clinical_data_integrity.sql](../../backend/sql/migrations/001_clinical_data_integrity.sql) | 2E debe coordinar validaciones de aplicación y base sin reescribir la migración histórica 001. |
| El PR #7 eliminó el permiso global de `superadmin` en [auth.permissions.js](../../backend/src/modules/auth/auth.permissions.js) y protege respuestas operativas/auditoría; la edición clínica previa aún permite actualizar notas | RN-27 cubierto para roles administrativos sin habilitar emergencia. RN-23 (inmutabilidad/adendas) y permisos por episodio siguen pendientes. |

**Demo y datos reales (regla transversal):** PsicoPanel está aún en desarrollo y no tiene usuarios reales; los registros existentes son ficticios y desechables (RN-28/ADR-018). En cambios de arquitectura, infraestructura, esquemas y decisiones funcionales, no introducir migraciones de registros demo, atribución histórica, conciliación, compatibilidad legacy ni recuperación exclusivamente para preservar esas pruebas. Regenerar datos ficticios reproducibles de ADR-019 en destinos aislados. Conservar migraciones SQL versionadas como historial del esquema, no confundirlas con preservar registros demo. No se consultó ninguna base en esta tarea ni se preservan conteos de demo como requisitos. Esta condición no permite borrar bases reales ni reinicializar demo sin autorización separada; no tocar volúmenes existentes. La futura estrategia para datos reales sí necesita diagnóstico autorizado de solo lectura, preservación, tratamiento de legacy, ensayo y rollout seguro (ADR-009, AB-06/17).

## Requisito transversal aprobado — Escenarios demo en 2A–2E

**Estado: APROBADO por el usuario; ADR-019 en [decisions.md](decisions.md).** Cada subetapa 2A–2E debe entregar datos demo **ficticios y reproducibles** conforme implemente sus funcionalidades. Es un criterio de aceptación de cada subetapa, sin esperar a la etapa 3 ni exigir que una demo anticipe funcionalidades todavía no implementadas.

Los escenarios deben permitir iniciar sesión como distintos psicólogos y pacientes, con cuentas demo y pasos de acceso documentados, para comprobar visualmente permisos, denegaciones y flujos desde cada perspectiva. Cada entrega debe indicar el estado inicial reproducible, los pasos y el resultado esperado para las funcionalidades que incorpora.

| Subetapa | Cobertura demo conforme se implemente su alcance |
| --- | --- |
| 2A (objetivo completo; PR B/C/D solo su porción) | Registro independiente, verificación, perfil privado/público y admisión independiente, consulta anónima, solicitud con confirmación final, invitación previa a cuenta, cancelación/caducidad y denegaciones sin acceso prematuro; separación de datos globales/clínicos, episodios y permisos entre distintos psicólogos y pacientes, incluido archivo propio y límites de acceso disponibles. |
| 2B | Derivación con resumen revisable, cambio directo, citas y avisos del cambio, pausa/reanudación/cierre y suspensión según los flujos entregados. |
| 2C | Antecedentes adicionales opcionales, autorización limitada, negativa, revocación y nueva autorización de adendas posteriores, sin herencia de permisos. |
| 2D | Agenda, conflictos de reserva y su resolución visible desde cuentas distintas; las garantías de concurrencia también se prueban automáticamente. |
| 2E | Visualización coherente de citas, fechas y día local entre cuentas con las zonas definidas por el diseño aprobado. |

Los datos y cuentas demo son **exclusivamente de desarrollo**, en un entorno aislado de datos reales; nunca se habilitan ni cargan automáticamente en producción. Cada implementación debe acompañarse de un procedimiento explícito y seguro para generar o restablecer esos escenarios: identificar y verificar entorno de desarrollo y destino aislado; generar en un destino nuevo; para restablecer, reproducir la demo en otro destino aislado nuevo, sin sobrescribir bases ni volúmenes existentes; detenerse ante un destino existente o un entorno que no sea de desarrollo; y documentar cómo acceder a las cuentas y verificar el estado inicial. El mecanismo y los comandos concretos se especificarán con la implementación, sin darlos por existentes o aprobados aquí.

**Las pruebas automatizadas de cada subetapa siguen siendo obligatorias.** Los escenarios demo complementan la comprobación visual y no sustituyen pruebas de permisos, integridad, concurrencia ni las demás verificaciones aplicables. Este requisito futuro no autoriza generar datos, restablecer la demo actual ni ejecutar código, SQL, schema, seeds o migraciones en este PR documental; se conserva el límite de RN-28/ADR-018.

## Etapa 0 — Infraestructura Docker

**Estado:** completada para desarrollo. **Dependencias:** ninguna etapa posterior. **Entregables existentes:** Compose, imágenes de desarrollo, inicialización de base nueva y guía en README.

**Criterios de cierre del alcance:** arranque local reproducible, salud de API/base, persistencia al reiniciar y separación de inicialización nueva frente a volúmenes existentes. Son capacidades documentadas por #1; no se levantaron contenedores para este PR documental. Los respaldos restaurables y despliegue de producción quedan pendientes en 5.

## Etapa 1 — Integridad clínica, autenticación y dependencias

**Estado:** completada para el alcance integrado de #2–#4. **Dependencia:** 0. **Entregables existentes:** [clinical-data-integrity.md](../clinical-data-integrity.md), [authentication-security.md](../authentication-security.md), migraciones [001](../../backend/sql/migrations/001_clinical_data_integrity.sql) y [002](../../backend/sql/migrations/002_auth_session_version.sql), pruebas en [backend/test](../../backend/test), manifests y lockfiles actualizados por #4.

**Criterios que deben preservarse:** bloqueo de borrado destructivo, conservación de versiones y citas, restricciones nota/cita, verificación de estado vigente del usuario y revocación persistente de JWT tras cambios de cuenta o contraseña. La migración 001 protege histórico; 002 versiona/revoca sesiones. No alterarlas ni usar schema/seed para actualizar expedientes existentes.

**Pendientes explícitos:** riesgos del audit de desarrollo, hardening (entre otros, intentos de login, almacenamiento de JWT, CORS, TLS y recuperación remota segura), mínimo privilegio y copias/restauración. No declarar preparación para producción por haber cerrado esta etapa.

## Etapa 2A — Identidad, directorio básico, vinculación inicial, episodios y permisos

**Ampliación de producto ADR-030, parcialmente implementada en fundamentos 008–011, sin operación clínica nueva:** identidad global, participantes explícitos (individual: uno; pareja: dos), tratamientos paralelos y vinculación independiente. 008 ya sucede al índice global de 003 con participantes/pertenencia bajo prepared; falta la transición operativa completa, preservando historial técnico SQL y autoría sin backfills ambiguos. La conservación/migración de futuros datos reales se define antes de recibirlos; no exigir compatibilidad ni migración de registros demo (RN-28/ADR-018, #43). Diseñar permisos/privacidad por episodio y participante, entrevista propia por tratamiento y validación profesional previa; ambos requieren entrevista propia y aceptación expresa, con objetivo conjunto; representación y validación técnica de ambas entrevistas pendientes AB-32. No se modifica SQL ni se activa el nuevo modelo en este PR. [Contrato documental y pendientes AB-28–37](../parallel-couple-episodes.md).

**Estado histórico de partida:** parcial: #7 backoffice, #8 fundamentos 003 y A/B/C integrados, sin despliegue habitual acreditado ni autorización por episodio. B entrega identidad/registro/verificación simulada; C, contactos seguros. D1/D2 privados integrados en #17/#18; D3 pendiente. **Dependencia:** 1 y cierre de propuestas aplicables ADR-006–ADR-009/AB-02/06/08/13–AB-37, según entrega. **Requisitos aprobados:** RN-01–RN-03/10/15–RN-17/21–RN-73; ADR-002/005/012–ADR-030 según alcance. **Entregables pendientes:** perfil público/directorio, solicitud e invitación inicial separadas de activación, validación profesional de entrevista antes de activar (precondición backend/DB), permisos por episodio/archivo, segmentación de datos clínicos y rollout seguro. No reinterpretar relaciones legacy activas como episodios.

**Criterios de aceptación:**

- Un paciente puede participar en varios tratamientos activos/pausados, con un responsable por episodio y sin accesos cruzados. Pareja es un tratamiento conjunto, no dos individuales. Vinculación independiente no inicia derivación ni cambia otros episodios. Reanudar pausa conserva ID; retorno tras finalización/A→B→A crea otro sin sobrescribir identidad/autoría. AB-37 está resuelta como producto: impedir dos episodios conjuntos activos de la misma pareja aunque cambien profesional, objetivos u orden de participantes; coexistencia individual con otro profesional permitida. Semántica de pausados y mecanismo pendientes antes de implementar; duplicados/concurrencia AB-34 todavía abiertos.
- Identidad global única sin exposición por búsqueda entre consultorios ni unión automática de coincidencias. Cuentas obligatorias, verificación progresiva y primer vínculo bilateral; paciente administra básicos, psicólogo solo pide corrección. AB-13 tiene decisión de producto aprobada; especificar sus métodos técnicos excepcionales pendientes antes de implementar duplicados/recuperación.
- Lectura/escritura segmentadas por episodio, autor y autorización. Archivo clínico completo de episodios propios, sin gestión actual ni episodios ajenos; adendas solo a notas propias aun cerradas. Borradores editables, finalizadas inmutables y nuevas adendas sin acceso heredado del receptor.
- Entrevista/riesgo/tareas/objetivos por episodio; riesgo inicial NO EVALUADO, evaluación/entrevista propias aun con antecedente. Paciente ve sus actividades históricas; notas sin visibilidad automática y ARCO separado. En pareja, ambos aceptan y tienen entrevista inicial propia validada antes de activar (RN-69); seguimiento destinado a cada uno, tareas individuales propias autorizadas y contenido compartido aprobado para ambos, sin publicar automáticamente aportaciones ni secretos (RN-67). DTO/API, permisos y publicación pendientes AB-30/31; AB-36 jurídica pendiente. Solo el profesional determina cumplimiento de objetivos, paciente consulta progreso y puede completar tareas, sin nuevos estados (RN-72/Issue #22); el control legacy de #26 fue retirado en #78. Su implementación por episodio sigue pendiente.
- `superadmin`, `admin` y `support` sin acceso clínico global ordinario ni exportación/alteración clínica; sin excepción de emergencia implícita.
- Se cubren alta de paciente, vínculos administrativos e invitaciones, expediente, entrevista, tareas, objetivos, riesgo, agenda, recurrencias, disponibilidad, espera y recordatorios. Ninguna ruta antigua debe saltarse las reglas ordinarias.
- Nuevos registros clínicos/operativos tienen atribución inequívoca según diseño aprobado. Legacy real ambiguo sin asignación inventada, con procedimiento mínimo autorizado/auditado compatible con RN-27 por definir; no construir conciliación manual solo para demo.
- 003 integrada es aditiva e idempotente: inconsistencias de claves bloquean instalación; vínculos múltiples/autoría ausente se diagnostican sin borrar ni elegir responsable. No modifica 001 ni 002 ni ejecuta schema/seed.
- El ensayo posterior usa una copia aislada y autorizada, comprueba conservación de datos y reaplicación, y define coordinación de todas las versiones/escritores durante el despliegue y recuperación sin perder historia.

**Aceptación adicional de directorio/vinculación (ADR-020–ADR-022/030):** registro sin episodio; perfiles privados por defecto, públicos solo por elección del aprobado; publicar y recibir solicitudes independientes; consulta anónima mínima sin pacientes; solicitudes autenticadas/verificadas con mensaje opcional privado y confirmación final; una pendiente iniciada por paciente en ambas esperas (cupo RN-37 conservado); cancelación/caducidad y antiabuso; invitación incluso sin cuenta previa, simultaneidad pendiente. Ningún pendiente habilita expediente ni rutas legacy. PostgreSQL debe arbitrar confirmaciones sin duplicar operaciones ni accesos cruzados, permitiendo tratamientos independientes; derivar uno sigue siendo 2B. Diseño conjunto, plazos, estados y límites necesitan aprobación.

**Antecedente de la secuencia A/B/C/D aprobada:** [plan de entregas](../identity-directory-delivery-plan.md). B verifica identidad y C protege cambios de contacto. Las autorizaciones de directorio, vinculación y activación se delimitaron por entrega posterior y se consultan en la planificación vigente. AB-23 aprobó expresamente la indisponibilidad temporal legacy; no autoriza otras pérdidas funcionales.

ADR-006/009 sustituyeron la propuesta de `care_relationships` como episodios: tabla independiente `clinical_episodes`, índice active/paused por paciente y referencias `episode_id` aprobados para 003. Es contrato histórico implementado, sin permisos activados. ADR-030 sustituye la exclusividad como producto y exige sucesora para participantes/coexistencia; SQL original intacto. Activación y retirada coordinada del fallback siguen pendientes.

**Reparto transversal:** 2A planifica participantes, paralelos, estructura/permisos para notas/adendas, resumen versionado, cambios, pausa/cierre, suspensión y agenda propia. 2B entrega sus flujos mínimos; 2C antecedentes adicionales/adendas y revocación; 2D amplía concurrencia. Dividir en PR acotados con dependencias explícitas, sin posponer fundamentos hasta 2C. La nueva integridad no puede basarse en exclusividad global ni en retirar solo el índice sin sustituir garantías. No se mueven entregas ni se aprueba calendario por documentarlo.

**Primer PR de 2A, integrado como #7 — RN-27 / ADR-017:** denegación clínica de `superadmin`, `admin` y `support` en rutas y servicios; proyecciones operativas de vínculos/cuentas; auditoría administrativa limitada a eventos de cuentas y metadatos permitidos, sin exponer eventos clínicos por filtros o límites. Se conservan registros históricos, consulta operativa, gestión de cuentas y aprobación/suspensión de psicólogos. La creación y cualquier cambio de estado de vínculos administrativos quedan temporalmente bloqueados hasta un mecanismo seguro de autorización bilateral; no pueden sincronizar acceso heredado ni alterar responsabilidad clínica. Las pruebas cubren denegaciones, proyecciones, pacientes/psicólogos y regresión JWT en PostgreSQL aislado. #7 no cerró 2A ni implementó AB-02/13.

**Dependencias pendientes tras los fundamentos:** segmentar por episodio, quitar el fallback heredado de psicólogos y resolver atribución histórica necesita el diseño y la autorización posteriores de ADR-006/009/AB-14/17. 003 ya se creó y ensayó en destinos desechables en #8; no se despliega en la base habitual, no se cambian 001/002 ni se usa schema/seed sobre bases pobladas. La revisión de identidad excepcional sigue pendiente. La admisión individual ficticia usa 013–017. ADR-029/RN-59–61 exigen entrevista completada y validada expresamente por el profesional responsable antes de activar todo episodio nuevo, con garantía futura en backend y DB. Vinculación y activación son distintas; una relación legacy activa no prueba episodio. La identidad personal no depende de entrevista. B solo retira el bloqueo global de UI; no implementa la precondición ni añade migraciones.

El [Issue #41](https://github.com/japh113/plataformaPsicologia/issues/41) conserva el discovery inicial de entrevistas configurables. La consolidación ADR-031 posterior amplía el flujo a autoadministrada y dirigida durante consulta clínica de admisión, con validación antes de activar; aprueba plantillas predefinidas/personalización limitada, sin editor avanzado para el MVP. 013–017 cubren el ensayo individual en ambas modalidades. El hito 1 retira el formulario global. Los mínimos clínicos, la custodia aplicable y la admisión de pareja conservan sus requisitos propios.

## Consolidación 2A — Dependencias y entregas acotadas

**Contrato documental, no encargo de implementación.** Las tablas conservan el corte de #44; participantes/pertenencia y sucesora de 003 ya se implementaron en 008, con 009–011 posteriores. Consultar la planificación vigente antes de interpretar «siguiente» o «pendiente» en estas secuencias. Base `main` `e15610289614c4e8eee03ac4fca875810d1439a3` con #43. Fuentes canónicas: [ADR-031/catálogo de decisiones](decisions.md#adr-031--consolidación-clínica-2a-y-admisión-en-dos-modalidades), [inventario y permisos](../patient-response-privacy.md#consolidación-2a--inventario-y-permisos-objetivo), [entrevistas/admisión](../stage2a-identity-directory-intake.md#admisión-clínica-y-entrevistas--contrato-objetivo). D01–D11 clínicos no son D-01–D-12 técnicos ni D1/D2/D3 profesionales. El detalle de cada acuerdo se mantiene en el catálogo, no se redefine aquí.

| Clasificación | Decisiones y evidencia | Límite del alcance |
| --- | --- | --- |
| Implementada y verificada por inspección estática | #7: exclusión BO; B/C: identidad/contactos y AB-23; #25: campos profesionales omitidos; #26: objetivos solo PSI; #27: seguimiento sin notas. 003: fundamentos SQL/estados, sin motor por episodio. | Resultados funcionales históricos en sus informes; sin pruebas HTTP/base nuevas aquí ni despliegue acreditado. No dar por implementados todos los acuerdos asociados. |
| Aprobada, pendiente de implementación en 2A | D01–D06 en clasificación/atribución/permisos; D08 como límite demo; diseño D09/D10; D11 y contrato de entrevistas en dos modalidades. Aislamiento D12, proyección D14, privacidad D15 y límites de divulgación D16. | Incluye datos/DTO, metadatos, realización independiente y validación previa; no todo el ciclo de vida, intercambio o baja asistida. Contrato mínimo de cada entrega antes de su código. |
| Dependencia 2B/2C u otra etapa | D09/D09.1 pausa/revisión/reanudación/cierre y D17 retiro/individual nuevo: 2B; D10/D10.1 documentación según estado y resolución de borradores, coordinadas con #35/2B; divulgación de nuevas adendas 2C. D12 intercambio específico y D14 entrega controlada: coordinar 2C/5; D18 cierre de cuenta, D19 baja profesional y procedimiento adicional D20: encargos posteriores con 2B/5. | Diseño de alcance/permisos en 2A, sin implementación inmediata de D09.1/D10.1 ni convertir sus flujos completos en prerequisito de participantes/fundamentos. Directorio D3 es otra entrega, no condición universal para invitación a conocido o diseño interno. |
| Pendiente de validación clínica/jurídica | D07 y aspectos dependientes D12–D20: custodia/terceros, ARCO, retención D13, confidencialidad D16, idoneidad D17 y procedimientos asistidos D18–D20. D11 mínimos de plantilla y admisión dirigida/consentimientos. | Validar antes de habilitar la capacidad que dependa de ello; no declarar cumplimiento ni automatizar excepciones/borrado/revelación. D13 conserva 90 días + 30 días después del cierre, con aviso previo y elegibilidad aún por definir. |
| Fuera del MVP | Editor avanzado D11, intercambio avanzado D12, permisos por pregunta/párrafo D15 y transferencias masivas automáticas D19. D21 no aprobada. | No adelantar red etapa 6, rediseño 4, motor de derivaciones 2B, consentimientos adicionales 2C ni ampliación de concurrencia 2D. Garantías atómicas mínimas de cada entrega sí son obligatorias. |

**Dependencias sin ciclo:** #39 (campos/privacidad), #31 (contrato de vinculación) y #35 (notas) son insumos de diseño de #30 (episodios), coordinados con #41 (entrevistas). Ninguno requiere terminar la implementación de #30 para definir su contrato. Implementar lectores/escritores sí requiere representación consistente de episodio, participante, audiencia y autoría. Esquema sucesor #36 se diseña con esos insumos; no escribirlo aquí. #38 solo aplica si el flujo incorpora identidad excepcional, no por defecto.

### Bloqueos reales, limitados a la capacidad correspondiente

| Capacidad siguiente | Condición concreta antes de implementarla/habilitarla | Qué puede avanzar sin esa capacidad |
| --- | --- | --- |
| Representación de participantes/pertenencia | Especificación técnica revisada para uno individual/dos pareja, un responsable, FK/autoría/alcance consistentes y sucesora del índice 003; conservar 001–007/manifiesto. | Diseño/PR de fundamentos con fixtures nuevos, sin activación ni migración de filas demo. La aprobación de producto no decide esquema técnico. |
| Permisos clínicos y nuevos tratamientos | Inventario completo de lectores/escritores/derivados cubierto, proyecciones por actor/audiencia, retiro coordinado de fallback y regresiones de aislamiento. No activar con rutas antiguas que lo eludan. | Fundamentos internos sin nuevos permisos; AB-23 permanece hasta corte completo. No construir una transición para salvar demos. |
| Vinculación operativa nueva | Cerrar AB-19/20/22 aplicables: estados/actos, cancelación/caducidad, colisiones/cupos, antiabuso/mensaje y retención; precondiciones de activación independientes. | Contrato de episodios/privacidad y permisos internos sin activar invitaciones/solicitudes. No inventar valores de propuestas D-01–D-12. |
| Activación/entrevistas | Asignación/permiso de admisión, consentimientos de dirigida y límites clínicos, versión/validación profesional por participante exigibles backend/DB; campos mínimos de plantilla revisados. | Versionado y separación de datos con acceso deshabilitado; no requiere editor avanzado ni automatismo D13. |
| Pareja con pausas/duplicados | Resolver semántica de pausados AB-37 antes de habilitar escenario que pueda crear o reanudar dupla incompatible. | Atribución y privacidad básica sin escoger una de las alternativas de D09 por inferencia. No restablecer exclusividad global por paciente. |
| Mostrar realización conjunta o divulgar aportación privada | Concretar audiencia de marcas individuales D05 y autorización/revisión aplicable D03/D07/D15/D16. | Instrucciones destinadas a ambos y seguimiento individual protegido; sin exponer datos cuyo permiso falte. |
| Nota final/adenda o archivo identificativo ampliado | D10.1 ya resuelve bloqueo en pausa y resolución documental al cierre; falta concretar mecanismos #35 de estados/autor, descarte trazable sin conservación indefinida de texto y procedimiento excepcional auditado. Decidir mínimo de identidad vigente del archivo si se amplía. | Fundamentos de pertenencia/autoría sin adelantar el ciclo completo 2B; omitir contactos actuales no necesarios, sin reducir expediente clínico propio aprobado. |

ARCO/retención, bajas D18/D19, procedimiento adicional D20, derivaciones y consentimiento adicional no son bloqueos generales de una migración de esquema o un lector interno deshabilitado. Sí bloquean el uso real de operaciones que dependan de sus decisiones. No permitir acceso BO global para suplir un procedimiento pendiente.

### División propuesta para futuros encargos separados

1. **Fundamentos sin activación:** diseño técnico revisado y sucesora de participantes/pertenencia/autoría, con restricciones de integridad y fixtures nuevos aislados. Cierre: cardinalidades y relaciones inválidas probadas, SQL histórico/hashes intactos y AB-23 conservado. No incluir rescate de demos, UI, invitaciones o derivaciones.
2. **Permisos y proyecciones:** introducir el alcance interno por episodio/participante/documento, limitar lectura/escritura por autor/estado y cubrir el inventario completo. Puede dividirse por dominios mientras el acceso nuevo permanezca deshabilitado; el corte final de todas las rutas debe ser coordinado. Cierre: matriz por rol y episodios paralelos, JSON recursivo de GET/POST/PUT/PATCH y regresiones #25–#27, sin bypass ni fallback para nuevos tratamientos.
3. **Admisión/entrevista:** una vez concretados sus permisos/consentimientos/campos, entregar plantillas limitadas/versiones, borrador privado/envío y documentación dirigida, con validación profesional backend/DB. Cierre: ambas modalidades y ambos integrantes, sin activación parcial, acceso al borrador o historia ajena. Sin editor avanzado ni cierre/eliminación automática D13.
4. **Vinculación/activación delimitada:** con #31 concretado y fundamentos/permisos implementados, incorporar las operaciones aprobadas sin activar por confirmación parcial ni entrevista no validada. Cierre: negativos en todas las rutas, cupos/colisiones y atomicidad mínima pertinentes. No agregar 2B/2C/D3 por implicación.

Notas finales/adendas #35 pueden planificarse en paralelo con contrato compatible; sus PR deben ser pequeños y propios. La planificación anterior no obliga a agrupar todo en un único PR de código ni concede autorización a ejecutarlo. La [matriz de pruebas futuras](../patient-response-privacy.md#barrera-de-activación-y-pruebas-del-siguiente-pr-de-código) delimita la evidencia de cada capacidad; ADR-019 exige demo ficticia solo conforme se implemente, nunca en este encargo Markdown.

### Incremento propuesto de fundamentos tras #44

**Estado posterior: 008 integrado; el corte de propuesta se conserva debajo.** El propietario aprobó las seis decisiones de #45, separación de creador/responsable y P2/P3. La entrega implementó el [subconjunto 008](../clinical-episodes-foundation.md#implementación-del-incremento-008--sin-activación) con [pruebas aisladas](../episode-participants-validation.md). El corte propuesto conservado debajo es su antecedente; no autoriza las siguientes entregas y el motor clínico por episodio sigue deshabilitado.


**Corte técnico documental del 30 de octubre de 2026:** `main` `8cb08bb82116acec94f7b86fbed6f288cb2f35fb`, PR #44 integrado, Issues #30/#31/#35/#36/#39 abiertos. Este diseño satisface el insumo de especificación de la entrega 1 anterior; no la autoriza ni la presenta como implementada. [Especificación y alternativas](../clinical-episodes-foundation.md#propuesta-técnica-2a--participantes-pertenencia-y-autoría), [atribución y corte de permisos](../patient-response-privacy.md#vinculación-técnica-propuesta-de-autor-sujeto-y-audiencia). No se crea etapa ni se amplía MVP.

**Un único primer PR de implementación propuesto:** sucesora futura de 007 (hoy candidato 008), cabecera de composición inmutable individual/pareja, CEP materializada, autoría profesional explícita y FK de pertenencia/autor de recursos con sujeto individual ya existentes. Incluye sustitución del índice global de 003 para contenedores internos prepared, barrera DB que impide active/paused/finalized y toda salida de prepared, e historia propia de cabecera para no inventar paciente singular de una pareja. Implementación limitada a SQL sucesora, runner/manifiesto, pruebas y fixtures/documentación pertinentes; no refactor general ni nuevos endpoints/lectores operativos.

Solo en PostgreSQL nuevo aislado, con preflight que rechaza filas clínicas preexistentes, sin backfill, conciliación, recuperación o compatibilidad de datos demo. SQL 001–007 y hashes originales intactos. La instalación de esa estructura no es activación ni despliegue; base estructural no se conecta al backend legacy para demostrar nuevos permisos. Las FK admiten fixtures sintéticos de integridad, no operaciones clínicas autorizadas. El índice final anti-duplicado active se diseña pero **no se implementa hasta resolver AB-37**; todo acceso a esa transición permanece cerrado en el primer PR.

**Antes de autorizar ese PR**, aprobar las opciones técnicas concretas de composición/CEP/colación, prepared/default/started_at y barrera DB, FK/autoría individual, historia y preflight expuestas en la especificación. Son elecciones acotadas, sin otra investigación general de producto. No hace falta resolver ahora invitaciones, derivaciones, editor, ARCO, retención D13 o el ciclo completo; sí resolver cada dependencia antes de su futura capacidad. AB-37 queda abierto y no se escoge una política para pausados por inferencia.

**Cierre exigible del primer PR:**

- Cardinalidad exacta y materialización atómica, sin terceros ni alteración de identidad/participantes/responsable; un profesional válido por episodio.
- Coexistencia estructural de individuales paralelos y pareja, incluidos paciente/profesional repetidos; sin simular tratamientos activos ni validaciones de entrevista.
- Creadores explícitos, FK nota/cita/tarea/espera al CEP correcto, rechazos de paciente/autor/episodio cruzados y NULL parcial; conservación de reglas actuales cita↔nota e historia, sin recursos conjuntos falsamente duplicados.
- Barrera prepared exigible por SQL directo; cero nuevos permisos/activación/rutas, AB-23 y JWT/backoffice intactos. Primer PR no da por entregado el aislamiento operativo por episodio.
- Ensayos PostgreSQL aislados de instalación vacía, replay/deriva/checksum, rollback/fallo/reintento y concurrencia de referencias; fixture poblado rechazado sin reparación. Unitarias backend, integración pertinente, frontend lint/build y demo ADR-019 del alcance conforme a las instrucciones de desarrollo.
- Demo estructural SQL y demo visual de regresión legacy con fixtures separados, siempre nuevos/propios y sin filas atribuidas expuestas a lectores legacy; pasos, cuentas ficticias, resultados y límites reproducibles. Sin UI nueva ni demostración ficticia de autorización por episodio.

**División posterior dentro de las entregas ya previstas**, sin autorización implícita:

| PR/corte futuro | Dependencia concreta | Cierre antes de habilitar |
| --- | --- | --- |
| Fundamentos mínimos (el único próximo PR propuesto) | Revisión/aprobación técnica de esta especificación | Invariantes y ensayos anteriores; active y permisos nuevos cerrados. |
| Ampliaciones de atribución por dominio, en PR pequeños | Fundamentos; contratos concretos AB-35/D05 cuando se incorporen sesiones/tareas conjuntas | Asistentes/sujetos/destinatarios, realizaciones independientes, historia por episodio y propagación en cada escritor. Nada nuevo habilitado mientras queden lectores legacy. |
| Permisos/proyecciones y corte completo | Atribución de todos los dominios usados, inventario #39 y reglas de autor/estado | Matriz y salidas completas probadas; retiro coordinado de OR/JOIN legacy, incluidos laterales. No basta cambiar patients. |
| Admisión/entrevista, entrega 3 | Permisos limitados y plantillas/mínimos/consentimientos concretos; modelo de asignación previo a activar | Ambas modalidades, versiones/autor y validación por integrante; sin clínica ordinaria ni editor avanzado. |
| Vinculación/activación, entrega 4 | #31 aplicable, permisos completos, admisión y validación backend/DB implementadas; AB-37 resuelto para pareja | Transacción con aceptaciones/verificaciones, sin parciales, concurrencia/idempotencia y barrera SQL de activación sustituida por garantías reales. |
| Notas finales/adendas #35 y ciclo 2B | Modelo de autor/episodio, concurrencia #32 y conservación D10.1 concretos | Finales inmutables, borradores por estado, resolución al cierre y adendas propias; divulgación de nuevas adendas 2C. No se implementa ahora ese ciclo. |

#36 se coordina para runner/compatibilidad y, antes de cualquier entorno persistente o datos reales, procedimientos específicos de migración/recuperación. No bloquea la estructura aislada por necesidad de salvar demo. D3 sigue independiente. No adelantar derivaciones 2B, intercambio 2C, concurrencia completa 2D, editor o rediseño por estos cortes. Cada futuro PR debe recibir su propia autorización y ensayar solo lo que entrega.

### Contradicciones reconciliadas y pendientes

| Evidencia previa | Reconciliación documental y precedencia |
| --- | --- |
| #41 describe exclusivamente respuesta PAC antes de primera consulta. | ADR-031 amplía a autoadministrada y dirigida en consulta clínica de admisión limitada; ADR-029/RN-59–61 quedan íntegros, sin activación anticipada. Issue no editado ni cerrado. |
| #41 seguía explorando GO/NO-GO de plantillas/editor. | D11 aprueba plantillas predefinidas/personalización limitada; faltan mínimos clínicos y contrato técnico, editor avanzado fuera del MVP. No repetir investigación general para reabrir ese acuerdo. |
| Propuestas de compatibilidad/historia de 2A podían interpretarse como obligación de salvar demo. | RN-28/ADR-018/#43 y D08 prevalecen: no migrar/conciliar registros demo; conservar SQL versionado y no borrar recursos existentes. Legacy real se revisará antes de recibirlo. |
| RN-71 dejaba continuidad individual con mismo PSI fuera de la entrega anterior. | D17 permite solicitar episodio nuevo solo si es ética/clínicamente apropiado; sin conversión, copia ni herencia. Procedimiento 2B, no regla jurídica universal. |
| D20 usa Habilitado/Suspendido/Deshabilitado; runtime D2 tiene otros valores/estados y cuenta global activa/inactiva. | Pendiente de correspondencia funcional y procedimiento. No equiparar Deshabilitado a rejected/inactive ni alterar permisos, enums o suspensión existente por inferencia. |
| D13 distingue borradores de documentación clínica conservable. | Separar cierre administrativo de episodio clínico, envío recibido y entrevista dirigida de borrador; 90/30 condicionados, no purga aprobada. |
| D09/D10 inicialmente dejaban sin precisión reanudación y cierre con borradores. | D09.1/D10.1 de ADR-031 completan esas reglas funcionales; quedan mecanismos de entrega, conservación diferenciada y excepción auditada. AB-37 sobre duplicados de pausados y D06 sobre identidad vigente en archivo siguen pendientes. |

### Verificación documental de esta consolidación

Corte inicial `d129e5d2d4fded89d089783a72dae07436f24510`: se contrastó el código del SHA base con los Issues #39/#30/#31/#35/#41 abiertos y el PR #43 integrado, mediante GitHub de solo lectura. Revisión local offline: validador `scripts/ci/docs.py` con base `origin/main`, 41 Markdown y 750 referencias (629 enlaces locales/fragmentos; las 121 URL externas no se comprueban por red con ese validador), IDs definidos, ADR-029/AB-25/RN-59–61 intactos y manifiesto/SQL históricos sin cambios. Suite existente `python -X utf8 -B -m unittest discover -s scripts/ci -p 'test_*.py' -v`: 10 pruebas aprobadas. `git diff --check` sin errores; alcance limitado a 11 Markdown, sin código/SQL/infraestructura/permisos ejecutables.

Continuación D09.1/D10.1 del mismo PR #44: se reconsultaron #30/#35 y el estado Draft/HEAD del PR. Cambio adicional limitado a seis documentos canónicos; reglas funcionales de pausa y cierre incorporadas, mecanismos pendientes y AB-37 sin resolver por inferencia. Validador repetido: 41 Markdown y 756 referencias (633 locales/fragmentos, 123 URL externas excluidas de comprobación offline), IDs válidos, decisiones protegidas y SQL/manifiesto intactos. Las mismas 10 pruebas offline y `git diff --check` pasan de nuevo; diff exclusivamente Markdown.

La CI del Draft PR realizará su matriz habitual y se consulta por su HEAD; esta revisión local no adelanta su resultado. No se ejecutaron manualmente schema, seeds, migraciones, Docker, bases ni demos; no se presenta evidencia funcional histórica como prueba nueva. Las pruebas de implementación de las matrices anteriores siguen siendo futuras.

### 2A-SEC — Revocaciones con privilegios mínimos

Incremento técnico posterior a #49, base main `50969e5957c4165bfd18a02b68805d9252a0abfa`: [009 y evaluador interno](../private-note-read-eligibility.md#2a-sec--revocaciones-con-privilegios-mínimos) encapsulan FOR SHARE bajo propietario NOLOGIN restringido y EXECUTE del lector, sin UPDATE directo de users/session_version. Incluye huella sucesora conservando 003–008, instalación/upgrade vacío aislado, negativos efectivos de ACL/abuso y carreras PostgreSQL con locks hasta COMMIT/ROLLBACK. Su cierre técnico se justifica por la evidencia del HEAD del Draft; no declara resuelta la autorización integral de 2A ni cierra #30/#35/#36/#39.

La [corrección P2-01](../private-note-read-eligibility.md#corrección-p2-01--privilegios-administrativos-de-rutinas) amplía exclusivamente el contrato 009 a ACL y permisos efectivos de rutinas administrativas en todos los esquemas, sin adoptar huellas 009 previas ni ampliar permisos clínicos. La evidencia del HEAD auditado anterior conserva su alcance histórico.

Aprovisionamiento operativo de rol/conexión/destino y compatibilidad de escritores siguen pendientes bajo #36. Sin instalación habitual, lectura de contenido, permisos positivos, activación, nuevas rutas, publicación ni corte parcial del fallback. Audiencia verificable y autorización/proyección clínica transaccional requieren entregas propias.

### Propuesta de incrementos de audiencia tras #50

**Antecedente documental #51; el subconjunto inicial está aprobado por [ADR-032](decisions.md#adr-032--original-profesional-privado-y-procedencia-técnica-v1) e implementado internamente en [010](../private-note-origins.md).** Los incrementos restantes requieren autorización propia. Base `main` `9f6884c35ca4a5a41f6416a6d93640df5973eeba` con #50 integrado. Fuente de alternativas A/B/C, esquema, matriz, riesgos y aceptación: [contrato de audiencia verificable](../patient-response-privacy.md#propuesta-2a--contrato-de-audiencia-verificable). No crea reglas funcionales nuevas ni cierra #30/#35/#36/#39/#41.

Secuencia de encargos separados propuesta:

1. **Integrado en #52, sin flujo operativo:** persistencia de evidencia privada para originales nuevos: contrato v1, inscripción atómica, FK/escritores restringidos e integridad mediante sucesora revisada, sin modificar 001–009. Contrato v1 y solución P2 del verificador diferido en [procedencia privada](../private-note-origins.md). Ensayos bajo prepared en PostgreSQL nuevo aislado autorizado; sin backfill, lectura o activación.
2. **Integrado en #54, sin instalación habitual ni conexión operativa:** [resolver interno de procedencia y 011](../private-note-origin-resolver.md). Reconoce professional_private desde constancia v1 exacta; desconocidos denegados. Evidencia interna distinta de audiencia operativa: audienceVerified:false, allowed:false, sin proyección de texto ni conexión a lectores operativos.
3. Versiones/clasificación/destinatarios y revocaciones de materiales, cuando se aprueben capacidad/política. Puede empezar con material nuevo sin datos privados; derivados de notas esperan #35 y autorizaciones/revisión aplicables.
4. Proyección interna transaccional de un dominio, con versión estable, estados/permisos aprobados, guardas/roles y todos sus escritores/revocadores. No reutilizar el diagnóstico post-COMMIT de #49/#50 para consultar después.
5. Integración completa de lectores/escritores/derivados y retirada coordinada del fallback antes de habilitar operaciones. Conservar AB-23 y permisos actuales hasta el corte integral probado.

Prepared permite evidencia/denegación internas, sin permiso de admisión ni clínica. Admisión limitada necesita contrato/consentimientos propios; activación mantiene entrevista propia suficiente y validada backend/DB por cada integrante. Archivo/estados/adendas #35/2B, divulgación 2C y revisión jurídica dependiente conservan sus puertas propias. D12–D16 no amplían automáticamente MVP; sin editor avanzado, intercambio general, ARCO, proveedores o despliegue por este diseño. La [matriz de futuros PR y pruebas](../patient-response-privacy.md#implementación-posterior-propuesta-y-aceptación) delimita cierre por incremento, sin tests ejecutables de contrato pendiente.

## Etapa 2B — Derivación con resumen, cambio directo y pausas/cierre

**Delimitación ADR-030, pendiente:** derivaciones por tratamiento, sin alterar otros episodios de ninguno de sus participantes. Pareja requiere confirmación expresa de ambos pacientes y requisitos profesionales/resumen revisable de la vía vigente; autorización adicional separada. Negativa impide completar y resolución posterior sigue abierta AB-33. Planificar historia/autoría inmutables y agenda del tratamiento: voluntariedad, abandono definitivo y distinción pausa/cierre/inasistencia aprobados; procedimiento AB-28/29 pendiente, sin extender unilateralidad individual a pareja. Depende de participantes, privacidad y permisos seguros de 2A; confidencialidad AB-30 y entrevista AB-32 bloquean sus respectivos flujos.

**Estado:** pendiente. **Dependencia:** 2A y contratos aplicables de AB-08/09/13/15/16. **Referencias:** RN-04–RN-06/18–RN-22/26, ADR-002/003/014/015. **Entregables previstos:** dos vías de cambio con UI mínima, resumen revisable/aprobado por versión exacta, solicitud única/cancelable, cancelación confirmada de futuras citas, notificaciones y pausa/reanudación/finalización; flujo de suspensión y resolución de citas según diseño aprobado. Cada entrega trae pruebas de permisos/concurrencia; no depende de 2C para poder negar antecedentes adicionales.

**Criterios de aceptación:**

- Profesional: A inicia, paciente acepta cambio y versión exacta del resumen obligatorio, B acepta. Paciente puede rechazar contenido con motivos y pedir revisiones; preservar versiones, sin forzar falsedad clínica. Solo resumen aprobado se comunica a B y sin él no completar esta vía. B ve remitente/datos mínimos, no notas antes de permiso pertinente.
- Directo: paciente verificado solicita y B acepta; A no consiente ni bloquea ni aporta resumen obligatorio. B solo recibe básicos proporcionados por paciente, sin historial automático ni divulgación innecesaria de identidad de A. Al completar se avisa a A sin nuevo contenido clínico.
- Se conserva una sola solicitud pendiente de cambio por paciente, cancelable e identificando el tratamiento derivado; aplicación conjunta por diseñar sin ampliar cupo por inferencia; antes del cambio atómico A sigue responsable de origen. Cerrar ese episodio y abrir destino no cambia profesional/autoría históricos ni afecta otros. Error/concurrencia no duplica el cambio ni lo deja parcial; tratamientos independientes sí coexisten. Mecánica transaccional propuesta ADR-008 por revisar.
- Negar antecedentes adicionales no impide derivación con resumen aprobado; ese resumen no habilita notas/entrevista/riesgo/contexto/tareas/objetivos del origen.
- Mostrar futuras citas con A del tratamiento derivado y exigir confirmación para cancelarlas consistentemente, preservando histórico y sin reprogramar con B; otras atenciones intactas. Resolver espera/recurrencias según contrato; no reatribuir inciertas. Pareja admite sesiones individuales y conjuntas diferenciadas en agenda/notas, sin secuencia fija; agenda, inasistencias y atribución pendientes AB-35. Una ausencia no convierte automáticamente conjunta en individual ni finaliza episodio; valoración y documentación profesional, conservando reglas vigentes RN-70.
- En individual, paciente o profesional inicia pausa/finaliza con confirmación/motivo apropiado y aviso, resolviendo antes futuras propias sin borrado. Pausa sin citas nuevas en ese episodio y reanudación con ambos. Cierre conserva pendientes como no completados por cierre; otros episodios intactos. Pareja: nadie obligado a continuar; abandono definitivo impide continuidad normal del conjunto, ausencia aislada no prueba abandono. Distinguir pausa temporal, cierre definitivo e inasistencia; profesional gestiona/documenta sin imponer continuidad. Confirmaciones, transiciones, avisos y agenda pendientes AB-28/29, sin cierre automático por ausencia ni reglas unilaterales inventadas.
- Suspensión: JWT inválido y sin nuevas citas; futuras pendientes de resolución, avisar sin motivo privado y sin cancelación automática. Sin cierre automático; cambio directo disponible. Rehabilitar sin restaurar vínculos cambiados/citas canceladas.
- Rutas de vinculación antiguas respetan flujo o se restringen; cerrar estados API, rechazo/cancelación/vencimiento y errores sin reabrir lo ya aprobado.

El bloqueo por paciente era candidato histórico; revisar orden de participantes/episodios y revalidación transaccional coordinada con todas las escrituras para ADR-030 antes de codificar. No confundir serialización con exclusividad global ni relegar UI mínima a 4. Demos futuras 2A/2B incluirán paralelos y pareja, parciales sin clínica y derivación de uno con los otros intactos; regresiones de aislamiento, consentimiento y concurrencia sin resolver políticas pendientes por inferencia.

**Precisiones funcionales aprobadas para entregas futuras del ciclo y notas:** [D09.1/D10.1 en ADR-031](decisions.md#precisiones-aprobadas-d091-y-d101--pausa-reanudación-y-cierre-documental) establecen pausa sin vencimiento y revisión profesional tras 12 meses de inactividad sin cierre automático; reanudación confirmada por participantes y PSI (ambos integrantes en pareja), revisando permisos/consentimientos/verificaciones aplicables. Sin nueva actividad conjunta durante pausa ni reapertura de finalizados. Documentación: borradores profesionales bloqueados en pausa, operación aplicable tras reanudar autorizadamente y resolución de borradores de sesiones realizadas antes del cierre; tras cierre sin sesiones nuevas ni edición ordinaria, con finales inmutables y correcciones por adenda o procedimiento excepcional auditado por definir. El descarte trazable no conserva indefinidamente su texto ni aplica plazos D13. Mecanismos/retención diferenciada requieren diseño; AB-37 sigue pendiente. No ampliar por ello implementación inmediata de 2A.

## Etapa 2C — Antecedentes adicionales opcionales, consentimiento y revocación

**Estado:** pendiente. **Dependencia:** 2A/2B, cierre de alcance compartible y método presencial (AB-01/02/04/05/10/12). **Referencias:** RN-07–RN-09/11/13/23, ADR-004/007/011/013. **Entregables previstos:** antecedentes adicionales propuestos por origen y autorizados aparte por paciente, consulta limitada, nueva autorización de adendas posteriores, revocación, evidencia/auditoría y UI mínima digital/presencial verificable. No desplazar aquí el resumen obligatorio/revisable de 2B.

**Criterios de aceptación:**

- Aceptar cambio o resumen no autoriza antecedentes adicionales; negarlos no bloquea 2B con sus condiciones respectivas (resumen aprobado obligatorio solo en profesional).
- Digital exige cuenta autenticada del paciente. Presencial sigue permitido aunque todos tengan cuenta obligatoria: documento firmado y verificación registrada de identidad/evidencia; cargarlo no habilita acceso automáticamente.
- Lo que se comparte coincide con lo autorizado y conserva autoría. Se prueba rechazo de elementos excluidos, metadatos y derivados no autorizados, y la cadena A→B→C sin herencia de consentimiento.
- La propuesta de alcance fijo identifica registros/versiones y destinatario; no incluye notas futuras implícitas. Una adenda posterior no llega al receptor sin NUEVA autorización expresa. Categorías/registros, representación, revisiones y duración siguen por resolver.
- Revocar restringe futuras consultas, incluidas sesiones/solicitudes concurrentes según contrato aprobado, y mantiene trazabilidad; no borra contenido clínico ni pretende retirar lo ya conocido.
- Se evalúa manifiesto de referencias/versiones frente a snapshots para evitar duplicación clínica innecesaria y acceso accidental a versiones posteriores. Los derechos ARCO siguen un procedimiento distinto.

No implementar esta etapa antes de decidir las verificaciones presenciales y el alcance exacto. Su UI funcional pertenece a 2C, no queda pendiente hasta 4.

## Etapa 2D — Concurrencia de reservas y citas

**Estado:** pendiente. **Dependencia:** atribución y permisos de 2A, estabilidad de 2B/2C. Puede estudiarse en paralelo a la planificación de 2C, sin adelantar implementación dependiente. **Entregables previstos:** contrato de conflictos y solución de concurrencia para citas, series, disponibilidad y espera.

**Criterios de aceptación:** reservas simultáneas no producen solapamientos. Varias citas activas del mismo paciente en un día requieren episodios y responsables distintos según el contrato aprobado del hito 2. Se preservan 60 minutos exactos e inicio a la hora cerrada. Se prueban cambio con cancelación confirmada, pausa/cierre, suspensión con citas pendientes de resolución, cruces entre profesionales, reprogramaciones/series, cancelación, nota y disponibilidad. Un fallo conserva atomicidad e histórico y devuelve conflicto comprensible. No diferir hasta 2D la atomicidad mínima necesaria para entregar 2B. Espera manual y prioridad 1, sin reserva automática.

## Etapa 2E — Zonas horarias

**Estado:** pendiente. **Dependencia:** modelo de agenda de 2A/2D y decisión de representación temporal. **Entregables previstos:** política de zona por operación/consultorio según diseño aprobado, contrato API/UI y plan de compatibilidad de fechas legacy.

**Criterios de aceptación:** retirar la dependencia de `America/Los_Angeles` fija sin sustituirla por otra zona global arbitraria; coinciden UI, API y validaciones SQL para citas/notas futuras, día local y conflictos. Cubrir límites de día y cambios estacionales donde apliquen; no reinterpretar silenciosamente citas históricas. Si cambia una protección temporal en base, hacerlo mediante evolución posterior revisada, conservando intactos los archivos históricos 001/002 y sus garantías.

## Etapa 3 — Pruebas y confiabilidad

**Estado:** pendiente como ampliación; existen pruebas backend/frontend y entorno [aislado](../../compose.episodes-test.yaml). [Plan histórico y aceptación CI-01–07](../ci-plan.md), con [implementación integrada](../ci-implementation.md). **Dependencia:** 2A–2E para su cierre integral; automatizar regresiones actuales puede hacerse antes en PR técnico autorizado. **Entregables previstos:** regresión transversal, matriz de permisos, carreras/fallos, trazabilidad y ensayos de actualización con fixtures legacy aislados; siete checks requeridos, artifacts saneados y Protect main ya integrados; ampliación de cobertura navegador de seguimiento/objetivos pendiente en [#33](https://github.com/japh113/plataformaPsicologia/issues/33).

**Criterios de aceptación:** escenarios RN y A→B→C/A→B→A reproducibles conforme se implementen; identidad/alta sin exposición entre consultorios; dos vías de cambio y resumen aprobado; pausa/cierre/suspensión; archivo completo propio/adendas con nueva autorización; denegaciones por actor/episodio/alcance; consentimiento digital/presencial y revocación concurrente; sin filtraciones por rutas secundarias; conservación de 001/002 y migración segura de datos reales. Verificar unitarias backend/frontend, integración, lint/build y navegador para implementación, con resultados/límites. Este PR Markdown no ejecuta suites funcionales ni bases. La CI vigente automatiza B/C/D2 y regresiones backend/frontend; no certifica los flujos aún pendientes. La etapa 3 amplía cobertura, no pospone pruebas esenciales de cada etapa 2. Las futuras regresiones de pareja incluyen dos activos de la misma dupla rechazados incluso con orden inverso/profesionales u objetivos distintos, coexistencia individual permitida, privacidad por participante, objetivos solo por profesional y ausencia sin conversión ni cierre automáticos. No prueban ahora mecanismos pendientes ni fijan la semántica de pausados.

## Etapa 4 — Frontend, experiencia y refactor gradual

**Estado:** pendiente. **Dependencia:** flujos 2B/2C ya funcionales y contratos verificados en 3 para el cierre integral. **Entregables previstos:** claridad de estados/permisos, accesibilidad, errores comprensibles, mejoras graduales del expediente y agenda y separación progresiva de lógica concentrada en [App.jsx](../../frontend/src/App.jsx) y pantallas grandes.

**Criterios de aceptación:** usuario distingue cambio de responsable de permiso de antecedentes; ve quién actúa y qué falta sin ruido visual; agenda conserva diseño y operación manual asistida; backoffice sigue separado. No hay regresión de aislamiento ni de versiones. Contratos y lógica quedan reutilizables para móvil sin ejecutar una migración completa a Expo/TypeScript en esta etapa por implicación automática.

## Etapa 5 — Preparación para producción

**Estado:** pendiente; sus investigaciones legales y operativas pueden iniciarse antes. **Dependencia de salida:** 3/4 y cierre de asuntos jurídicos/operativos bloqueantes. **Entregables previstos:** revisión legal mexicana, avisos y contratos según operaciones reales, atención ARCO separada, política de conservación y excepciones, hardening y resolución/aceptación fundada de riesgos de desarrollo, respaldo/restauración, monitoreo, gestión de incidentes y procedimiento de despliegue.

**Criterios de aceptación:** restauración ensayada con evidencia, mínimo privilegio de aplicación/migraciones, secretos y TLS adecuados, recuperación de cuenta por canal privado, controles de intentos/sesiones y exposición de datos revisados. Despliegue coordina réplicas y migraciones, cuenta con monitoreo y recuperación sin reintroducir permisos inseguros ni borrar histórico. No declarar cumplimiento legal sin revisión competente ni usar Docker de desarrollo como despliegue de producción.

## Etapa 6 — Red estatal y nacional

**Estado:** visión futura, sin implementación inmediata. **Dependencia:** aislamiento y derivación confiables, operación de producción validada y alcance de red aprobado. **Entregables futuros:** reseñas, reputación, filtros avanzados, descubrimiento, funciones y operación de red estatal/nacional y evolución de derivaciones entre consultorios. El directorio público básico, perfil optativo y admisión inicial pertenecen a 2A por ADR-020; no duplicarlos como pendientes exclusivos de 6.

**Criterios de aceptación futuros:** red sin acceso implícito ni búsqueda que revele pacientes/tratamientos de otro consultorio; identidad global, tratamientos paralelos con un responsable por episodio, participantes explícitos y permiso separado/no heredable (ADR-030). Validar límites públicos, escalabilidad y operación por estado antes de expandir; no convertir red en clínica con expedientes compartidos.

## Herramienta sugerida por tipo de trabajo

| Trabajo | Sugerencia |
| --- | --- |
| Cerrar decisiones de producto, revisar escenarios y delimitar encargos | ChatGPT para planificación con el usuario y referencia explícita a estos documentos |
| Contrastar código, implementar etapas autorizadas y verificar localmente | Codex local sobre una rama acotada y datos de prueba aislados |
| Auditoría independiente y verificación del HEAD definitivo | Work conforme al [flujo de continuidad](../project-checkpoint.md#flujo-de-desarrollo-y-actualización) |

Este flujo de continuidad requiere auditoría independiente de Work para cambios de riesgo alto antes de la decisión de integración del propietario; no exige delegar agentes ni usar todas las herramientas para cada tarea auxiliar. Antes del siguiente prompt de implementación deben resolverse los asuntos abiertos que afecten a 2A; el resto conserva estado abierto y su etapa bloqueante en [decisions.md](decisions.md).
