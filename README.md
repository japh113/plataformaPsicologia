# PsicoPanel

El [checkpoint](docs/project-checkpoint.md) recoge el estado verificado y los límites de los ensayos. El [roadmap](docs/product/roadmap.md#planificación-vigente-por-hitos-funcionales) recoge los hitos aprobados del MVP individual y el backlog.

Plataforma para psicólogos independientes y pacientes: agenda, disponibilidad, espera manual asistida, tareas, notas y seguimiento clínico, con backoffice separado. Los objetivos terapéuticos por episodio siguen pendientes tras la retirada de los objetivos globales legacy en #78.

La aplicación activa es web (React/Vite + Express JavaScript + PostgreSQL). React Native/Expo y TypeScript son dirección futura; esa dirección no autoriza iniciar una migración.

## Estado y fuentes

| Necesidad | Fuente |
| --- | --- |
| Navegar documentación y distinguir estado actual/futuro | [docs/README.md](docs/README.md) |
| Trabajar como agente en este repositorio | [AGENTS.md](AGENTS.md) |
| Arquitectura implementada y fundamentos no activados | [docs/architecture.md](docs/architecture.md) |
| Identidad y verificación B | [Guía y demo](docs/patient-identity-verification.md), [evidencia aislada](docs/patient-identity-validation.md) |
| Desarrollo Docker/WSL, pruebas y demos aisladas | [docs/development.md](docs/development.md) |
| Contribuir por rama y PR; CI, evidencia y aceptación | [CONTRIBUTING.md](CONTRIBUTING.md), [implementación](docs/ci-implementation.md), [resultados](docs/ci-validation.md) |
| Contrato C y evidencia histórica final | [Cambio seguro de contactos](docs/contact-changes.md), [deadline](docs/contact-change-deadline-validation.md); informes anteriores: [inicial](docs/contact-change-validation.md), [primera revisión P2](docs/contact-change-review-validation.md) |
| Producto y reglas aprobadas | [Visión](docs/product/vision.md), [decisiones](docs/product/decisions.md), [reglas](docs/product/business-rules.md), [roadmap](docs/product/roadmap.md) |
| Estado, riesgos residuales y backlog GitHub | [Checkpoint vigente](docs/project-checkpoint.md) y [matriz de Issues](docs/product/roadmap.md#matriz-de-issues-abiertos); seguimiento no equivale a autorización |
| Próximas entregas y decisiones pendientes | [Plan A/B/C/D](docs/identity-directory-delivery-plan.md), [diseño 2A](docs/stage2a-identity-directory-intake.md), [mutaciones legacy](docs/stage2a-legacy-mutations.md) |
| Reorganización y notas históricas | [Inventario vigente](docs/documentation-inventory.md), [archivo de abril](docs/archive/notes-2026-04-13.md) |

## Desarrollo y seguridad

Docker local usa Node 24 y PostgreSQL 17; no requiere instalar npm en host. [Preparación y comandos](docs/development.md) con secretos locales propios y dependencias por lockfile. App: http://localhost:5173; API: http://localhost:5000/api; salud: http://localhost:5000/api/health, solo con entorno autorizado levantado.

No ejecutar schema/seed o normalizadores como actualización de bases existentes. Aplicar migraciones sobre la base habitual o alterar contenedores/volúmenes existentes requiere destino verificado y autorización específica. Se conservan SQL 001–024 y sus hashes. Las sucesoras 003–024 requieren ejecución explícita en su entorno autorizado. Guías: [integridad](docs/clinical-data-integrity.md), [autenticación](docs/authentication-security.md), [fundamentos 003](docs/clinical-episodes-foundation.md).

Roles reales: patient, psychologist, support, admin y superadmin. Los tres administrativos no tienen acceso clínico global ordinario. Hoy todavía existe autorización legacy por paciente: ni registro, verificación o directorio autorizan clínica nueva por sí solos.

AB-23 bloquea las altas unilaterales y nuevas vinculaciones legacy para todas las cuentas. La primera consulta individual ficticia exige la precondición de activación en backend y PostgreSQL según ADR-029/RN-59–61. [Contrato de primera consulta](docs/stage2a-identity-directory-intake.md#primera-consulta-individual-ficticia-por-episodio) Entrega por rama nueva y PR hacia main; merge y cambios administrativos requieren autorización posterior.
