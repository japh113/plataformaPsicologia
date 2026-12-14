# PsicoPanel — Checkpoint de continuidad

## Estado y uso

Corte del **13 de diciembre de 2026**. `origin/main` verificado en [`c366a995a0f25c2409a5c44aee4b48c26d2f545e`](https://github.com/japh113/plataformaPsicologia/commit/c366a995a0f25c2409a5c44aee4b48c26d2f545e), árbol `5f04e6b46268b56d0495413561389f1c9ba038f6`. SQL **001–027** integrado, con [manifiesto y hashes](../backend/sql/migrations/manifest.json).

**Hitos 1–3 implementados y verificados para ensayos ficticios aislados.** El hito 1 incorporó admisión individual en dos modalidades (#79). El hito 2 incorporó primera consulta y unificó el recorrido (#82/#84/#86). El hito 3 incorporó acreditación manual (#87), directorio optativo y el correctivo de sesión restringida (#89), y solicitud pública individual con entrada al acuerdo y a la admisión existente (#90). [Contrato de atención individual](stage2a-identity-directory-intake.md#diseño-propuesto-del-recorrido-unificado-de-atención)

**Hito 4.1 implementado, verificado e integrado para ensayos ficticios aislados.** El [PR #93](https://github.com/japh113/plataformaPsicologia/pull/93) integró el mismo árbol del [HEAD auditado `b2694edffa018c9c5c78fea606ac0c9da0e80640`](https://github.com/japh113/plataformaPsicologia/commit/b2694edffa018c9c5c78fea606ac0c9da0e80640). Los dos P2 quedaron corregidos y reauditados según el cierre del propietario. CARE vuelve a cubrir la frontera por sesión con el recorrido anterior habilitado, y la excepción tras revocar admisión queda limitada a citas futuras pendientes de resolución. En el SHA de integración aprobaron [los siete checks de CI](https://github.com/japh113/plataformaPsicologia/actions/runs/47551346264) y [los tres análisis CodeQL](https://github.com/japh113/plataformaPsicologia/actions/runs/47551345891) en el primer intento.

**Mantenimiento previo a 4.2 integrado en [#94](https://github.com/japh113/plataformaPsicologia/pull/94).** El árbol coincide con el revisado. [CI premerge 7/7](https://github.com/japh113/plataformaPsicologia/actions/runs/47898898889), [CI de main 7/7 y artifacts del primer intento](https://github.com/japh113/plataformaPsicologia/actions/runs/47903188060) y [análisis CodeQL de main 3/3](https://github.com/japh113/plataformaPsicologia/actions/runs/47901129488).

**Valoración funcional favorable del propietario.** La prueba manual del recorrido ficticio no identificó defectos funcionales que exigieran cambios en ese corte. La ausencia inicial de horarios se debió a la falta de disponibilidad configurada en la cuenta profesional ficticia.

**Hito 4.2 integrado, verificado y cerrado para ensayos ficticios.** El [PR #95](https://github.com/japh113/plataformaPsicologia/pull/95) integró el árbol auditado. El propietario aceptó el resultado funcional y visual. La auditoría independiente declaró P2 y P3 resueltos con dictamen **APTO PARA INTEGRACIÓN**. [CI de main 7/7](https://github.com/japh113/plataformaPsicologia/actions/runs/48697411931) · [CodeQL de main 3/3](https://github.com/japh113/plataformaPsicologia/actions/runs/48697410443).

**Agenda · Bloque 1 integrado, verificado y cerrado para ensayos ficticios aislados.** [#96](https://github.com/japh113/plataformaPsicologia/pull/96) integró el árbol del [HEAD auditado `29b08fca95f86a3610d602cd2c36df2ce00bc2fe`](https://github.com/japh113/plataformaPsicologia/commit/29b08fca95f86a3610d602cd2c36df2ce00bc2fe). El dictamen comunicado es **APTO PARA INTEGRACIÓN**. Quedaron resueltos los P2 de cancelación sobre revisión exacta y de coherencia de fecha y zona al pasar de Inicio a Agenda. La limitación diagnóstica residual de CARE04 corresponde a un fallo intermitente anterior cuyo artifact carece de detalle para atribuir la aserción exacta. CARE04 conserva su cobertura y la evidencia posterior pasa. [Verificación de CARE04](development.md#verificación-focalizada-de-care04) · [CI de main 7/7 y seis artifacts del primer intento](https://github.com/japh113/plataformaPsicologia/actions/runs/49200756853) · [CodeQL de main 3/3](https://github.com/japh113/plataformaPsicologia/actions/runs/49200756333)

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
| Agenda por episodio 025–027 | Primera consulta y seguimiento autorizados, citas de identidad estable, cancelación sobre revisión exacta, historial acotado, zona IANA, disponibilidad y excepciones, reprogramación, inasistencias e Inicio contextual. La guarda arbitra con los escritores legacy. [Contrato del bloque 1](stage2a-identity-directory-intake.md#consolidación-de-agenda--bloque-1) | Ensayo ficticio aislado. La medición de contención para operación habitual sigue pendiente. [#34](https://github.com/japh113/plataformaPsicologia/issues/34) |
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

El corte conserva **25 alertas históricas abiertas de CodeQL** según la consulta de GitHub para `refs/heads/main`. Los tres análisis y el check independiente `CodeQL` son evidencias distintas. En el main consultado, Dependabot registra cero alertas abiertas. #94 corrigió [#30, minimatch del backend](https://github.com/japh113/plataformaPsicologia/security/dependabot/30) y [#31, cross-spawn del frontend](https://github.com/japh113/plataformaPsicologia/security/dependabot/31). La [revalidación posterior al hito 3](security-codeql-triage.md#revalidación-posterior-al-hito-3) conserva el corte anterior. El TLS con certificado de servidor PostgreSQL verificado sigue como requisito antes de conexiones remotas sensibles en [#37](https://github.com/japh113/plataformaPsicologia/issues/37).

[Protect main](https://github.com/japh113/plataformaPsicologia/rules/25440100) reconsultado de solo lectura el 13 de noviembre: activo, PR requerido, conversaciones resueltas, siete checks estrictos y sin bypass. Esta consulta histórica no acredita checks ni artifacts vigentes; los análisis de bases anteriores son evidencia histórica, no prueba del presente HEAD. Verificar HEAD, base, merge de prueba, intento y análisis aplicables antes de integrar. La auditoría independiente conserva su alcance y su HEAD.

Checks: `ci/docs`, `ci/backend-unit`, `ci/frontend`, `ci/postgres`, `ci/browser`, `ci/evidence`, `ci/required`; además análisis CodeQL JavaScript/TypeScript, Python y Actions. Artifacts **14 días**, no archivo histórico permanente. [Workflow](../.github/workflows/ci.yml) con [allowlist documental verificada y evidencia de no aplicabilidad](ci-implementation.md#ruta-documental-y-eventos) integrada en #66; los siete checks se conservan y solo cuatro suites pueden declararse no aplicables tras recomputar ambas diferencias y merge efectivo; [implementación](ci-implementation.md), [pins Node 24](ci-node24.md) e [inventario AST](ci-inventory-security.md). No cambiar configuración para facilitar aprobación.

## Pendientes por hito

**Consolidación de Agenda · Bloque 2.** Alcance aprobado para un Draft en ensayo ficticio aislado. Comprende series, espera por turno y episodio y frecuencia terapéutica. El contrato del Draft documenta SQL 028 y sus fronteras. La integración depende de la evidencia del HEAD, la auditoría y la decisión del propietario. [Decisión](product/decisions.md#agenda--bloque-2-alcance-aprobado) · [Contrato](stage2a-identity-directory-intake.md#consolidación-de-agenda--bloque-2)

El archivo profesional y las adendas históricas propias se coordinan con 4.3. La revisión integral de Inicio y la retirada selectiva conservan su lugar en 4.5. [Planificación vigente](product/roadmap.md#hito-4--continuidad-clínica-individual)

La **operación clínica real sigue pendiente de autorización** y de validaciones clínicas, jurídicas, profesionales y de seguridad. México es la referencia inicial para revisar mínimos documentales, identificación, autoría y firma, custodia, conservación diferenciada, acceso profesional histórico y derechos de acceso del paciente.

## Restricciones críticas

La política clínica ordinaria deniega sin audiencia verificada. La activación para la primera consulta ficticia se limita al flujo aislado de SQL 018, con vigencia comprobada por operación. Tareas, notas, citas y seguimiento legacy mantienen sus contratos y el backoffice conserva su separación. Las credenciales técnicas de admisión y bilateral se reservan a sus conexiones aisladas.
Conservar SQL 001–027, manifiesto, hashes y ledger. Ensayos solo en destinos nuevos ficticios autorizados. La exposición habitual, proveedores, nuevas vías de vinculación, activación, merge y despliegue requieren sus autorizaciones correspondientes.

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
