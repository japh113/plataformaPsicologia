# PsicoPanel — Checkpoint de continuidad

## Estado y uso

Corte del **7 de diciembre de 2026**. `origin/main` verificado en [`4360e0153540a960aa1be4e28f6f30802218715b`](https://github.com/japh113/plataformaPsicologia/commit/4360e0153540a960aa1be4e28f6f30802218715b), árbol `c3670b8baadfc0f5cd95a60a6a29b8259e0ddab0`. SQL **001–025** integrado, con [manifiesto y hashes](../backend/sql/migrations/manifest.json).

**Hitos 1–3 implementados y verificados para ensayos ficticios aislados.** El hito 1 incorporó admisión individual en dos modalidades (#79). El hito 2 incorporó primera consulta y unificó el recorrido (#82/#84/#86). El hito 3 incorporó acreditación manual (#87), directorio optativo y el correctivo de sesión restringida (#89), y solicitud pública individual con entrada al acuerdo y a la admisión existente (#90). [Contrato de atención individual](stage2a-identity-directory-intake.md#diseño-propuesto-del-recorrido-unificado-de-atención)

**Hito 4.1 implementado, verificado e integrado para ensayos ficticios aislados.** El [PR #93](https://github.com/japh113/plataformaPsicologia/pull/93) integró el mismo árbol del [HEAD auditado `b2694edffa018c9c5c78fea606ac0c9da0e80640`](https://github.com/japh113/plataformaPsicologia/commit/b2694edffa018c9c5c78fea606ac0c9da0e80640). Los dos P2 quedaron corregidos y reauditados según el cierre del propietario. CARE vuelve a cubrir la frontera por sesión con el recorrido anterior habilitado, y la excepción tras revocar admisión queda limitada a citas futuras pendientes de resolución. En el SHA de integración aprobaron [los siete checks de CI](https://github.com/japh113/plataformaPsicologia/actions/runs/47551346264) y [los tres análisis CodeQL](https://github.com/japh113/plataformaPsicologia/actions/runs/47551345891) en el primer intento.

**Mantenimiento previo a 4.2 integrado en [#94](https://github.com/japh113/plataformaPsicologia/pull/94).** El árbol coincide con el revisado. [CI premerge 7/7](https://github.com/japh113/plataformaPsicologia/actions/runs/47898898889), [CI de main 7/7 y artifacts del primer intento](https://github.com/japh113/plataformaPsicologia/actions/runs/47903188060) y [análisis CodeQL de main 3/3](https://github.com/japh113/plataformaPsicologia/actions/runs/47901129488).

**Valoración funcional favorable del propietario.** La prueba manual del recorrido ficticio no identificó defectos funcionales que exigieran cambios en ese corte. La ausencia inicial de horarios se debió a la falta de disponibilidad configurada en la cuenta profesional ficticia.

**Hito 4.2 en [Draft #95](https://github.com/japh113/plataformaPsicologia/pull/95).** El propietario realizó la prueba manual funcional del HEAD `9a57ef2834df83dca8d6da71e12832612b61f121` con resultado favorable. Ese corte obtuvo [CI 7/7 y seis artifacts](https://github.com/japh113/plataformaPsicologia/actions/runs/47917908835) y [tres análisis CodeQL](https://github.com/japh113/plataformaPsicologia/actions/runs/47917904274), con el check independiente aprobado. La primera iteración visual, en el HEAD `7d0752ddd8951c7fec2fed0c9a23271a7b0f1b15`, obtuvo [CI 7/7](https://github.com/japh113/plataformaPsicologia/actions/runs/47955611986), [análisis CodeQL 3/3](https://github.com/japh113/plataformaPsicologia/actions/runs/47955606431) y check independiente exitoso. El propietario autorizó la [segunda iteración visual](product/decisions.md#human-care-clinical). La aceptación visual, la evidencia remota del HEAD definitivo y la auditoría independiente siguen pendientes.

**2A parcial.** #29 y #88 están cerrados como completados. #31 sigue abierto y parcialmente satisfecho. [#80](https://github.com/japh113/plataformaPsicologia/issues/80) conserva riesgo de disponibilidad aceptado temporalmente en desarrollo. La declaración del propietario y RN-28/ADR-018 sustentan el carácter ficticio y desechable de los datos de ensayo.

## Capacidades y fronteras actuales

| Área | Integrado y verificable en código | Deshabilitado o pendiente |
| --- | --- | --- |
| Aplicación y operación legacy | Web React/Vite, Express JavaScript, PostgreSQL; agenda, disponibilidad, espera manual, tareas y seguimiento; objetivos globales retirados en #78. Backoffice separado; proyecciones privadas #25–#27. | Autorización aún por paciente/fallback legacy; no aislamiento operativo completo por episodio. React Native/Expo/TypeScript son dirección futura. |
| A/B/C | Registro adulto, identidad/verificación simulada, contactos con reautenticación y revocación de sesiones. AB-23 bloquea nuevas vinculaciones legacy globalmente. | Proveedores reales y recuperación excepcional pendientes. AB-23 rige también para las cuentas nuevas. |
| D1/D2 y acreditación 023 | Perfil privado, sesiones restringidas, versiones, fotografías y acreditación manual sobre la versión exacta de altas ficticias. | Configuración y esquema explícitos. Validación profesional y jurídica real pendiente. |
| Directorio / solicitud pública 024 | Publicación optativa y recepción independiente según elegibilidad. Solicitud pública individual desde el directorio, aceptación profesional y confirmación expresa del paciente. | Ensayo aislado. El acuerdo deja admisión pendiente. |
| Bilateral 013/020 | Acuerdo adulto preclínico, referencias privadas, bandejas/entrega simulada, terminales, restricciones, cuotas y revocación; #71/#72 integrados. Índice contextual y nombre autorizado v2 en #84. | Flag apagado, solo sandbox; sin permiso de entrevista o clínica derivado. Admisión 014 integrada en #74; sin clínica ordinaria. |
| Admisión 014 | Consentimiento específico, borrador PAC privado, envíos/versiones/correcciones y validación exacta; consulta propia conservada tras revocación; #74 integrado. | Solo ensayo ficticio, flags apagados; sin mínimos clínicos acreditados, custodia profesional posterior ni activación. |
| Ficha privada 015 / valoración 016 | 015 integrado: riesgo inicial NO EVALUADO, contexto independiente, historia inmutable y resolución denegadora. 016 integrado: consumidor autenticado de admisión con consentimiento v2 y envío exacto. 017 integrada en #77 añade dirigida ficticia. | Clínica general, activación ordinaria, custodia postrevocación e instalación habitual pendientes. El objetivo narrativo de notas se conserva. RN-72 para objetivos terapéuticos por episodio sigue pendiente. |
| Primera consulta 018/019 | Suficiencia exacta, consentimiento separado, activación, cita y original privado en sandbox; retiro autenticado durante suspensión. | Operación habitual, custodia posterior y expediente integral pendientes. |
| Agenda por episodio 025 | Consentimiento inicial continuado para primera consulta y sesiones posteriores del mismo episodio. Citas de identidad estable, cancelaciones atribuidas con liberación de turno, historial mínimo propio y arbitraje transaccional con agenda y disponibilidad legacy. [Contrato integrado](stage2a-identity-directory-intake.md#agenda-individual-por-episodio) | Ensayo ficticio aislado. Configuración de zona horaria por profesional, medición de contención de la guarda compartida y escalabilidad del historial en 4.2 pendientes. |
| Fundamentos 008/009 | Participantes/pertenencia/autoría explícitos, resolutores de recursos y evaluadores denegadores; bloqueo de cuenta con LOGIN mínimo. | Los fundamentos por sí solos no conceden lectura ni activación. La primera consulta ficticia tiene su autorización aislada. |
| Procedencia 010/011 | Nacimiento atómico de originales nuevos con constancia privada y reconocimiento interno de tupla exacta (`originVerified:true` solo con evidencia). | `audienceVerified:false`, `allowed:false`; resolver no conectado a lectores operativos. Sin texto, inscripción retroactiva, publicación ni finalización/adendas. |
| Seguridad 012 | Admisión bcrypt durable por titular antes del cálculo: 10/900 s, cinco fallos previos, replays con contraseña, revalidación A/B y descarte de conexión ante BEGIN/COMMIT incierto. | Carga DB previa, multicuenta y despliegue pendientes de evaluación contextual. No protege automáticamente todas las operaciones autenticadas. |

La [arquitectura](architecture.md#sql-integrado-y-fundamentos-no-activados) enlaza el runner y los contratos técnicos por dominio. La evidencia de destinos nuevos y ficticios acredita sus propios ensayos.

## Decisiones aprobadas y pendientes

El [MVP individual y la evolución incremental](product/decisions.md#mvp-individual-y-evolución-incremental) fijan el alcance del producto. El [contrato bilateral](stage2a-identity-directory-intake.md#invitaciones-bilaterales-seguras--contrato-del-primer-incremento) y las [decisiones A–E](product/decisions.md#solicitudes-públicas-individuales--decisiones-ae-aprobadas) regulan el acuerdo y la vía pública. La retención definitiva, respaldos, supresión, bloqueo y ARCO mantienen sus validaciones previas a uso real.

Cada activación exige entrevista propia suficiente y validación profesional. El sandbox de primera consulta exige la precondición en backend/DB. El [contrato de admisión](stage2a-identity-directory-intake.md#admisión-clínica-y-entrevistas--contrato-objetivo) y el [inventario de privacidad](patient-response-privacy.md#consolidación-2a--inventario-y-permisos-objetivo) conservan las fronteras de audiencia. **D21 sigue sin aprobación.** El editor avanzado queda fuera del MVP y D12–D20 no amplían automáticamente 2A.

## Integraciones que explican el corte

| Entregas integradas | Resultado y evidencia histórica |
| --- | --- |
| #43/#44 | Demo desechable sin conciliación y consolidación ADR-031; [decisiones](product/decisions.md). No motor clínico. |
| #45–#48 | Diseño, 008, autorización denegadora y recursos verificables; [fundamentos](clinical-episodes-foundation.md), [validación](episode-participants-validation.md), [autorización](episode-authorization-foundation.md), [recursos](episode-resource-resolution.md). |
| #49/#50 | Elegibilidad interna y 009 con privilegios mínimos; [contrato](private-note-read-eligibility.md). |
| #51/#52 | Alternativas de audiencia, aprobación ADR-032 e implementación 010; [propuesta restante](patient-response-privacy.md#propuesta-2a--contrato-de-audiencia-verificable), [procedencia](private-note-origins.md). No aprobar en bloque el diseño de materiales. |
| #53/#54 | Continuidad documental y resolver 011; [contrato](private-note-origin-resolver.md). El siguiente candidato del checkpoint anterior ya está integrado. |
| #55 | Correo sin ReDoS y limitadores públicos antes de DB/bcrypt; [límites por proceso](public-auth-hardening.md). |
| #56/#57 | Dependencias backend y retirada de instalación npm raíz obsoleta; [auditoría de consumidores](backend-dependency-security.md). |
| #58–#60 | Vite/PostCSS, minimatch de desarrollo y Zod transitivo; [frontend](frontend-dependency-security.md), [backend](backend-minimatch-security.md). Conteos históricos npm no equivalen a auditoría nueva. |
| #61 | Inventario CI con AST completo, fallos cerrados y límites de recursos; [evidencia y dependencia de Node/Acorn](ci-inventory-security.md). |
| #62 | Admisión bcrypt/012 y correcciones auditadas, incluido BEGIN incierto; [diseño aprobado](contact-bcrypt-admission-design.md), [evidencia](contact-bcrypt-admission-validation.md). |
| #63/#64/#67 | Rebaseline/índices, [contrato mínimo de admisión](stage2a-identity-directory-intake.md#admisión-clínica-y-entrevistas--contrato-objetivo) y contrato bilateral D-VIN-01–07. #64 aún comparaba A/B; #67 incorpora A y primer corte sin código. D-VIN-08–14 precisó producto y parámetros; su implementación bilateral posterior está integrada como 013. |
| #78 | Retirada de objetivos globales HTTP/UI; se conservan tareas y objetivo narrativo de la nota. [Contrato e inventario](objective-completion-authorization.md#retirada-de-objetivos-globales--cambio-de-alcance-de-78). |
| #65/#66/#68 | Protocolo asíncrono, allowlist documental verificable y jobs ligeros de metadatos sin publicar éxito `ci/*` ya integrados; siete checks y artifacts 14 días conservados. [Clasificación real](../scripts/ci/classification.py), sin inferir fast path por extensión Markdown. |

Antecedentes A/B/C/D1/D2 y #25–#27: [corte histórico #40](operational-status.md). Los checkpoints previos quedan consultables en [Git antes de este rebaseline](https://github.com/japh113/plataformaPsicologia/blob/9ada64b2b529a2849b4881396585a3756a3781c1/docs/project-checkpoint.md), incluida observación P3 de cobertura PostgreSQL de #52: mejora no bloqueante, sin vulnerabilidad confirmada. 011 agrega pruebas SET-only reales para su alcance; no atribuirles cobertura universal de todas las variantes de 010.

## Seguridad y CI

El corte conserva **25 alertas históricas abiertas de CodeQL** según la verificación comunicada por el propietario. Los análisis de #93 y el check independiente `CodeQL` son evidencias distintas. En el main consultado, Dependabot registra cero alertas abiertas. #94 corrigió [#30, minimatch del backend](https://github.com/japh113/plataformaPsicologia/security/dependabot/30) y [#31, cross-spawn del frontend](https://github.com/japh113/plataformaPsicologia/security/dependabot/31). La [revalidación posterior al hito 3](security-codeql-triage.md#revalidación-posterior-al-hito-3) conserva el corte anterior. El TLS con certificado de servidor PostgreSQL verificado sigue como requisito antes de conexiones remotas sensibles en [#37](https://github.com/japh113/plataformaPsicologia/issues/37).

[Protect main](https://github.com/japh113/plataformaPsicologia/rules/25440100) reconsultado de solo lectura el 13 de noviembre: activo, PR requerido, conversaciones resueltas, siete checks estrictos y sin bypass. Esta consulta histórica no acredita checks ni artifacts vigentes; los análisis de bases anteriores son evidencia histórica, no prueba del presente HEAD. Verificar HEAD, base, merge de prueba, intento y análisis aplicables antes de integrar. La auditoría independiente conserva su alcance y su HEAD.

Checks: `ci/docs`, `ci/backend-unit`, `ci/frontend`, `ci/postgres`, `ci/browser`, `ci/evidence`, `ci/required`; además análisis CodeQL JavaScript/TypeScript, Python y Actions. Artifacts **14 días**, no archivo histórico permanente. [Workflow](../.github/workflows/ci.yml) con [allowlist documental verificada y evidencia de no aplicabilidad](ci-implementation.md#ruta-documental-y-eventos) integrada en #66; los siete checks se conservan y solo cuatro suites pueden declararse no aplicables tras recomputar ambas diferencias y merge efectivo; [implementación](ci-implementation.md), [pins Node 24](ci-node24.md) e [inventario AST](ci-inventory-security.md). No cambiar configuración para facilitar aprobación.

## Pendientes por hito

**Hito 4.2 aprobado en dirección y alcance.** Las [decisiones A–F](product/decisions.md#expediente-clínico-por-episodio--hito-42) fijan el primer corte de documentación privada durante tratamiento activo, concurrencia por revisión y evolución de tarjetas, ficha e historial. El Draft implementa SQL 026 para ensayo ficticio. La verificación del HEAD definitivo, la auditoría independiente y la integración siguen el flujo de entrega. El archivo profesional y las adendas históricas propias se coordinan con 4.3. La [planificación vigente](product/roadmap.md#planificación-vigente-por-hitos-funcionales) y la [matriz de Issues](product/roadmap.md#matriz-de-issues-abiertos) conservan las dependencias por entrega.

La segunda iteración visual incorpora vistas independientes, composición de ficha más compacta, tokens compartidos, transiciones funcionales y la marca de dos hojas. El ensayo visual aislado comprobó la paginación, la recuperación de un error de consulta, los borradores y la experiencia del paciente en Chromium, con un episodio de una sesión y otro de 113 citas. La revisión local de admisión pasó sus 26 casos, incluido ADM19. [Dirección y aplicación](product/decisions.md#human-care-clinical) · [Capturas](evidence/human-care-clinical-v2/)

El intento 1 del segundo HEAD visual falló en VIN02 y el gate obligatorio lo rechazó. El ZIP verificado registra una aserción sin HTTP inesperados y muestra el SVG en la vista del paciente. La reproducción aislada falló en el selector del texto de la marca anterior. VIN ahora comprueba el SVG accesible y cargado, con los controles de navegación, foco, contraste y desbordamiento de escritorio y móvil. [Evidencia del fallo](https://github.com/japh113/plataformaPsicologia/actions/runs/47985029189/artifacts/16134187044)

El cierre de 4.2 incorpora la exclusividad individual por paciente y profesional en SQL 026, las acciones de preparación y activación condicionadas, los indicadores de Mis pacientes y el Directorio centrado. La integración aislada comprueba que la exclusividad sobrevive al retiro de consentimiento, revocación o cambio de acuerdo, y que dos profesionales pueden mantener tratamientos independientes. El cierre clínico que libera la pareja sigue previsto para 4.3. [Contrato](stage2a-identity-directory-intake.md#exclusividad-individual-en-el-cierre-de-42) · [Precisiones aprobadas](product/decisions.md#precisiones-aprobadas-para-el-cierre-de-42) · [Distribución y capturas anteriores](development.md#distribución-visual-del-hito-42)

La consolidación de 4.2 combina filtros por episodio, ocupa el ancho útil con tres indicadores y deja los expedientes anteriores en un acceso secundario condicionado a su disponibilidad. Notas y Citas usan controles compactos y períodos consultados por cursor. Los conteos de notas y citas se limitan a su página. [Recorrido de prueba](development.md#cierre-de-42-en-la-demo)

En el HEAD de referencia `e532c0f8b1dff5e21e9886ad02a77b627ed9b4c0`, el navegador del push agotó la espera de CARE04. Se verificaron ambos ZIP y sus manifiestos sobre el mismo merge sintético. El intento fallido no registró HTTP inesperados. La repetición aislada ubicó la espera en «Aceptar tratamiento» tras la confirmación profesional. Durante CARE03, esa repetición registró respuestas HTTP 429 con `Retry-After: 1`, que corresponden a los cupos concurrentes de trabajo. El artifact remoto no conserva el selector ni permite atribuir el fallo a esos rechazos locales. CARE04 observa el éxito del POST exacto y vuelve a abrir el acuerdo correcto para leer el estado confirmado. Se mantienen las aserciones funcionales, cuotas y gates. [Intento fallido](https://github.com/japh113/plataformaPsicologia/actions/runs/48379541028/artifacts/16322573739) · [Intento satisfactorio](https://github.com/japh113/plataformaPsicologia/actions/runs/48379602171/artifacts/16323214031)

La **operación clínica real sigue pendiente de autorización** y de validaciones clínicas, jurídicas, profesionales y de seguridad. México es la referencia inicial para revisar mínimos documentales, identificación, autoría y firma, custodia, conservación diferenciada, acceso profesional histórico y derechos de acceso del paciente.

## Restricciones críticas

La política clínica ordinaria deniega sin audiencia verificada. La activación para la primera consulta ficticia se limita al flujo aislado de SQL 018, con vigencia comprobada por operación. Tareas, notas, citas y seguimiento legacy mantienen sus contratos y el backoffice conserva su separación. Las credenciales técnicas de admisión y bilateral se reservan a sus conexiones aisladas.
Conservar SQL 001–025, manifiesto, hashes y ledger. Ensayos solo en destinos nuevos ficticios autorizados. La exposición habitual, proveedores, nuevas vías de vinculación, activación, merge y despliegue requieren sus autorizaciones correspondientes.

## Flujo de desarrollo y actualización

1. Propietario delimita y aprueba producto/alcance concreto.
2. Codex reconsulta main, PRs, Issues/seguridad aplicables y diff; preserva cambios ajenos y entrega rama + PR **Draft**.
3. CI ejecuta los siete checks y análisis aplicables. Verificar evidencia/artifacts del HEAD final, base, merge probado e intento.
4. Work audita independientemente los cambios de riesgo alto y los de riesgo medio que lo requieran. En riesgo bajo, Work es opcional. Codex corrige bloqueantes y la reauditoría cubre el delta, aprovechando evidencia válida del mismo HEAD y alcance.
5. Propietario decide integración. Sin merge automático ni siguiente incremento implícito.
6. Tras integración autorizada, verificar main y **reemplazar el corte vigente** de este checkpoint. Conservar cronologías/resultados en informes por fecha/SHA y enlaces Git, no acumular cada encargo aquí.

## Cómo retomar el trabajo en otra conversación

1. Leer [AGENTS](../AGENTS.md), este checkpoint, la [planificación vigente](product/roadmap.md#planificación-vigente-por-hitos-funcionales) y las [decisiones aprobadas](product/decisions.md). Revalidar `main` y cualquier rama, Draft o evidencia del nuevo encargo.
2. Para #28, consultar el [contrato D2](private-professional-management.md#acreditación-manual-e-incorporación-restringida), los límites de la acreditación de ensayo y la validación para uso real.
3. Consultar el [contrato integrado de #86](stage2a-identity-directory-intake.md#diseño-propuesto-del-recorrido-unificado-de-atención) cuando el encargo afecte el recorrido individual. Cada incremento posterior requiere autorización propia.
