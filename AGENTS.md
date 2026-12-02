# AGENTS

## Ruta mínima de continuidad

1. Leer este archivo: reglas generales y límites.
2. Leer [checkpoint](docs/project-checkpoint.md): estado vigente, SHA remoto consultado y capacidades reales.
3. Leer [planificación vigente](docs/product/roadmap.md#planificación-vigente-por-hitos-funcionales): hitos aprobados, dependencias e incremento vigente.
4. Leer los ADR, reglas y contratos específicos del alcance en el [índice](docs/README.md). Consultar [arquitectura](docs/architecture.md) y [desarrollo](docs/development.md) cuando la tarea los requiera.
5. Abrir informes históricos solo para comprobar evidencia necesaria. El [inventario](docs/documentation-inventory.md) distingue contratos, propuestas e historia; no hace falta leer todo docs/ en cada sesión.

Corte del 1 de diciembre de 2026. `main` revalidado en `d0f07b599c08166481b62697f4fdf936b203c193`, merge de [#89](https://github.com/japh113/plataformaPsicologia/pull/89). **2A parcial.** Hitos 1 y 2, acreditación manual y directorio integrados para ensayos ficticios aislados. [#29](https://github.com/japh113/plataformaPsicologia/issues/29) y [#88](https://github.com/japh113/plataformaPsicologia/issues/88) cerrados. El incremento autorizado de [#31](https://github.com/japh113/plataformaPsicologia/issues/31) abarca la solicitud pública individual y el acuerdo bilateral. #80 sigue abierto con riesgo residual de disponibilidad aceptado temporalmente en desarrollo. Reconsultar checkout, GitHub y [checkpoint](docs/project-checkpoint.md) antes de trabajar.

**Estrategia C y secuencia por hitos — APROBADAS por el propietario:** admisión individual, primera consulta individual ficticia y segura, acreditación/directorio optativo/solicitudes, continuidad clínica y pareja, piloto y producción. Cada retirada exige alcance propio, revisión de todos sus consumidores y pruebas. Conservar infraestructura compartida y seguridad. La secuencia orienta próximos encargos sujetos a aprobación.

## Alcance y límites operativos

- Cada trabajo requiere alcance y autorización propios. Un Issue, candidato del roadmap, informe histórico o PR integrado no autoriza el siguiente incremento. Verificar `origin/main`, PRs, Issues y seguridad pertinentes, estado/diff e instrucciones aplicables antes de editar. Preservar cambios ajenos; usar rama de tarea y commits descriptivos. Publicar solo el PR autorizado; sin push directo a main, merge ni despliegue por costumbre.
- PsicoPanel es React/Vite + Express JavaScript + PostgreSQL. React Native/Expo y TypeScript son dirección futura, sin migración actual. Preservar servicios reutilizables, contratos y estilo existente.
- Conservar los SQL integrados **001–023**, sus entradas en el manifiesto y sus hashes. No ejecutar schema/seed, normalizadores o migraciones sobre bases existentes/habituales, ni alterar datos, contenedores o volúmenes preexistentes. Instalación y despliegue requieren destino y autorización explícitos; Git/CI no los acreditan.
- Desarrollo Docker/WSL según [development.md](docs/development.md). No instalar herramientas en host ni reconstruir el entorno habitual para suplir npm sin autorización. Ensayos autorizados solo en PostgreSQL nuevo, aislado y con recursos propios verificados.
- RN-28/ADR-018: datos actuales ficticios, sin usuarios reales según declaración de producto; no migrar ni conciliar demo para salvarla, sin autorización para borrar/restablecer recursos existentes. Demos ADR-019 solo conforme al incremento autorizado.
- Conservar AB-23 y las barreras de [mutaciones legacy](docs/stage2a-legacy-mutations.md), para cuentas nuevas y existentes; no resolver ni borrar pendientes antiguos. No debilitar el fallback de capacidades todavía activas ni conectar LOGINs técnicos/fixtures atribuidos al pool o lectores habituales. Activación exige aislamiento integral y retiro coordinado probado.
- No inferir DOB, identidad, verificación, episodio, autoría, audiencia ni validación histórica desde edad, entrevista, contacto, vínculo o aprobación. Sin fusiones de identidad ni vías alternativas para menores.
- Entrevista propia suficiente y validación profesional antes de cada activación nueva (ADR-029/RN-59–61), con precondición exigible en backend y PostgreSQL para cada flujo habilitado. ADR-031 aprueba dos modalidades y plantillas predefinidas con personalización limitada; editor avanzado fuera del MVP. D21 no aprobada; D12–D20 no amplían automáticamente MVP/2A.
- D2, acreditación manual y D3 requieren sus condiciones y configuración explícita. El alcance de #29 y #31 limita el directorio y la vía pública de solicitud a ensayos ficticios aislados. Otras vías de vinculación, clínica, proveedores, credenciales remotas, recuperación excepcional y emergencia requieren aprobación propia. Acreditación, identidad y directorio no conceden clínica.

## Colaboración

Mantener objetivo, alcance y criterio de cierre acordados. Antes de iniciar una fase compleja, inventariar todos los bloqueantes reales y proponer una solución integrada. Solicitar aprobación del propietario solo ante decisiones significativas de producto, privacidad, seguridad, costos, alcance o riesgo. Codex resuelve detalles técnicos ordinarios mediante propuestas fundamentadas sujetas a auditoría. No inventar decisiones, identificadores, fases o PRs; no encadenar documentación ni reabrir acuerdos sin contradicción o riesgo nuevo demostrado. Respetar acuerdos y distinguir APROBADO, PROPUESTO, IMPLEMENTADO y VERIFICADO. Los hallazgos no bloqueantes no amplían el encargo. Terminar al cumplir alcance y verificaciones, sin siguiente incremento implícito.

## Calidad visual, usabilidad y experiencia de usuario

Esta política aplica a todo incremento que modifique interfaces. Además de una implementación correcta y sus pruebas, el cierre requiere una experiencia visual cuidada, profesional, coherente, intuitiva, accesible y comprensible.

- Revisar los componentes y patrones pertinentes antes de implementar. Respetar los colores, la tipografía, la iconografía, los espaciados, los componentes, la navegación y los patrones de interacción de PsicoPanel. Reutilizar aquello que funcione bien y corregir los patrones deficientes dentro del alcance autorizado.
- Diseñar los recorridos desde la perspectiva de quienes los usan. Mostrar el estado actual, los pasos completados, lo pendiente y la siguiente acción cuando corresponda. Usar lenguaje natural y comprensible para pacientes, psicólogos y administradores, y reservar la terminología interna para los casos en que sea necesaria.
- Dar prioridad visual a la acción principal y distinguir las acciones secundarias y sensibles. Mostrar las acciones de acuerdo con el contexto, el estado y la autorización, preservando los derechos y controles obligatorios. Explicar las consecuencias de las operaciones sensibles y pedir confirmación proporcional al riesgo.
- Evitar duplicidades, sobrecarga visual, formularios innecesarios y navegación confusa. Contemplar carga, vacío, error, éxito y conflictos con mensajes útiles y siguientes acciones claras. Comprobar legibilidad, contraste, accesibilidad básica y navegación por teclado.
- Revisar visualmente y verificar la usabilidad de los recorridos principales en escritorio y móvil antes de publicar el Draft PR. Incluir capturas representativas de ambos formatos. Las pruebas automatizadas complementan la revisión visual y la aceptación manual del propietario. Ajustar la revisión al alcance y al riesgo para evitar rondas innecesarias.

Justificar los cambios visuales en el PR. Avisar previamente al propietario sobre cambios significativos de marca, navegación, distribución o experiencia y obtener su aprobación antes de apartarse de la dirección acordada. La política se limita a las interfaces del incremento autorizado y preserva la seguridad, la privacidad y la integridad. Un rediseño global, nuevas dependencias visuales, funcionalidades adicionales y modificaciones ajenas requieren autorización propia.

## Invariantes de producto

Backoffice separado de clínica: support lector operativo; admin/superadmin gestionan funciones autorizadas, sin acceso clínico global ordinario ni break-glass implícito (RN-27).

Citas de 60 minutos exactos a la hora cerrada. El mismo paciente puede tener varias citas en un día si pertenecen a episodios y profesionales distintos y sus horarios son disjuntos. Mantener el cupo diario en la agenda legacy sin atribución y para el mismo paciente/profesional. Las colisiones ajenas devuelven indisponibilidad neutra. No completar citas futuras. Nota solo desde cita completada no futura; cita con nota no vuelve a pendiente/cancelada. Conservar historia; finalización/adendas RN-23 siguen pendientes (#35).

Espera manual: sugerir prioridad 1 y conservar decisión profesional. Disponibilidad con múltiples bloques, excepciones y rangos; no dejar citas futuras sin cobertura. Menos ruido en expediente, modales cuando se sature, agenda mensual calendario, chips compactos semanales/mensuales y colores semánticos distintos.

## Verificación y entrega

Aplicar el [flujo del checkpoint](docs/project-checkpoint.md#flujo-de-desarrollo-y-actualización): propietario delimita/aprueba; Codex entrega Draft; siete checks; auditoría según riesgo; Codex corrige bloqueantes; se verifica el HEAD final; propietario decide integración. Verificar main después y actualizar documentación. No iniciar el siguiente candidato automáticamente.

Antes de cerrar: revisar diff, alcance y permisos. Código funcional: unitarias backend, integración pertinente aislada, frontend lint/build y demo ficticia ADR-019. Agenda exige evaluar backend/frontend, espera y disponibilidad. Markdown solo: contrastar código/GitHub, enlaces/fragmentos/IDs, decisiones y hashes; no ejecutar manualmente bases ni demos. CI conserva siete checks y artifacts de **14 días** del HEAD final en runners nuevos: matriz completa para cambios técnicos/mixtos, push a main y ejecución manual; solo la allowlist documental verificada admite suites explícitamente no aplicables según el [contrato CI](docs/ci-implementation.md#ruta-documental-y-eventos). Documentar lo no disponible; evidencia histórica nunca cuenta como prueba nueva. Commitear documentación y publicar solo la rama/PR autorizados.

### Auditoría proporcional al riesgo

- Riesgo alto, incluida cualquier concesión clínica o cambio de seguridad, privacidad o integridad, exige auditoría independiente de Work antes de integrar. Para riesgo medio, realizar revisión independiente cuando una necesidad demostrada la justifique. Work es opcional para riesgo bajo.
- Al corregir hallazgos, reauditar el delta y sus consecuencias. Reutilizar evidencia válida del mismo HEAD y alcance. Mantener evidencia del HEAD definitivo y los checks aplicables.
- Elegir modelos y esfuerzo proporcionales a complejidad y riesgo. El ahorro de créditos conserva todas las garantías clínicas, de seguridad y verificación. Cada incremento posterior requiere autorización propia.

### CI asíncrona: no consumir agentes esperando checks

- **Codex y Work no deben permanecer activos esperando** a que GitHub Actions termine ni realizar polling repetitivo de checks, jobs, logs o artifacts. La espera pasiva y la ejecución de CI pertenecen a GitHub, no al trabajo del agente.
- **Codex:** completar el alcance autorizado, las validaciones locales posibles y publicar el PR/HEAD. Consultar como máximo una vez que la CI haya iniciado; si sigue en ejecución, terminar la intervención con SHA, enlaces, comprobaciones realizadas y estado **`CI pendiente`**. No afirmar éxito ni inventar artifacts todavía no disponibles.
- **Work:** auditar código/contratos sin esperar la CI. Si al consultar una vez la evidencia ya está completa, verificar HEAD, checks y artifacts pertinentes; si no, entregar dictamen de contenido y señalar exactamente qué validación sigue pendiente. No repetir consultas solo para observar el progreso.
- **Propietario:** comprobar después la finalización de CI/CodeQL y los artifacts del HEAD definitivo, y solicitar una intervención adicional únicamente si hay fallos, cambio de HEAD, evidencia faltante o una revisión específica necesaria. El estado comunicado por el propietario no sustituye comprobar la evidencia requerida antes de integrar.
- **CodeQL:** comprobar por separado el check independiente `CodeQL`, los tres jobs de análisis y el estado de las alertas del HEAD exacto. Verificar los artifacts del mismo HEAD e intento. Un análisis exitoso puede coexistir con una alerta que bloquee el check. Toda excepción fundamentada requiere decisión del propietario.
- **Puerta de merge inalterada:** ningún PR se integra sin los siete checks obligatorios, análisis aplicables, evidencia del HEAD final y auditorías exigidas. El protocolo reduce consultas y consumo; no relaja pruebas, privacidad, seguridad ni aprobación del propietario.

Referencias de implementación: frontend/src/App.jsx, AppointmentsScreen y NotesScreen; servicios auth, patients, appointments y availability, más lectores laterales del inventario de arquitectura.

## Mantenimiento documental

El checkpoint **se actualiza**, no acumula encargos/PR indefinidamente. Los ADR preservan decisiones aprobadas; el roadmap, prioridades y dependencias; los contratos, comportamiento exigible; los informes históricos, evidencia por fecha/commit; los Issues, trabajo pendiente y estado remoto. No duplicar todos los ADR aquí. Ningún documento histórico autoriza trabajo nuevo. Actualizar el inventario cuando se añadan documentos; cualquier traslado/consolidación/eliminación requiere alcance separado y auditoría de consumidores.
