# GitHub Actions — implementación y evidencia

CI integrada mediante #14, PR documental #15 y bloqueo negativo #16 cerrado sin merge. Protect main exige los siete checks con política estricta y sin bypass, consultado de solo lectura antes de D1. Base histórica de implementación `58c7b095be237b526d489152a0eab387da3d8d5d`; los informes de entonces conservan su corte. [Plan](ci-plan.md), [evidencia D1](professional-persistence-validation.md). Sin cambios administrativos por D1.

## Componentes

[Workflow](../.github/workflows/ci.yml): `ci/docs`, `ci/backend-unit`, `ci/frontend`, `ci/postgres`, `ci/browser`, `ci/evidence`, `ci/required`. Todos los eventos `opened`, `synchronize`, `reopened` y `edited` publican los siete jobs reales: título/cuerpo, cambio de base y payload ambiguo recorren la misma validación. Se retiran el router y los reconocimientos `metadata/*`. La [ruta documental verificada](#ruta-documental-y-eventos) conserva sus contextos y declara explícitamente las suites no aplicables; los cambios técnicos/mixtos ejecutan la matriz completa. La matriz no cancela componentes al fallar otro. Cada evento/intento tiene grupo propio por workflow/run/intento, con `cancel-in-progress:false`: ningún evento obsoleto puede cancelar ni sustituir una ejecución pendiente del grupo de otro evento. No se garantiza orden de finalización ni se reutiliza evidencia. `ready_for_review` no dispara este workflow: el contenido ya se valida desde Draft. `push` se limita a main. Dispatch permite repetición explícita cuando el workflow esté en main.

Ubuntu 24.04 alojado por GitHub, Node 24.22.0 para aplicación y suites, PostgreSQL 17 y navegador oficial por digest amd64 en [versions.json](../scripts/ci/versions.json). Acciones fijadas a commits upstream verificados por API. Chromium corresponde al navegador fijado por Playwright 1.64.0 y [lockfile](../scripts/ci/browser/package-lock.json); sus versiones reales se registran (Node del contenedor navegador 24.21.0, distinto del Node de aplicación). Las imágenes de aplicación CI usan el digest Node sin cambiar los Dockerfiles habituales. Cada build CI usa su propio tag e imagen, sin reutilizar imágenes de otro run ni caches de dependencias. Las revisiones de versiones se hacen por PR.

[run.py](../scripts/ci/run.py) ejecuta los scripts existentes y exige casos TAP ejecutados, sin fallos, omisiones ni cancelaciones. Se conserva inventario de nombres/resultados, sin diagnósticos privados. Frontend ejecuta pruebas, lint y build por separado. PostgreSQL ejecuta guardas Python, episodios y todas las integraciones existentes, incluida la nueva suite SQL/HTTP D1 por test:integration. D1 mantiene B/C y no inventa un recorrido D de navegador. B y C tienen recorridos Chromium desktop/móvil separados, cada uno con DB nueva. Se exigen todos los IDs declarados por cada driver, resultado PASS, capturas enmascaradas y cero errores inesperados. La prueba B de fecha inexistente asigna explícitamente 30 de febrero al control date real mediante fixture DOM y exige que Chromium lo sanee a vacío y bloquee el envío sin HTTP. Evita depender de cómo el teclado segmentado normaliza fechas según locale; el rechazo backend se cubre en integración.

El [inventario versionado](../scripts/ci/browser-cases.json) cubre B, C, D2, VIN, ADM, CARE, ACR, D3 y REQ. Se exige cada grupo completo, casos PASS, ausencia de eventos inesperados, runtime del commit efectivo, capturas enmascaradas y comprobación de aislamiento y limpieza por grupo. La [solicitud pública individual](stage2a-identity-directory-intake.md#solicitudes-públicas-individuales-en-el-ensayo) cuenta con integración HTTP/PostgreSQL y cobertura Chromium REQ01–REQ05.

## Aislamiento y límites

[sandbox.py](../scripts/ci/sandbox.py) reutiliza las guardas de imágenes existentes y Compose de pruebas; nunca levanta Compose habitual. Nombres CI con run/intento/UUID nuevo por destino, inventario real previo y preflight de ausencia de recursos, PostgreSQL tmpfs, red DB internal, cero puertos DB, sin volumen persistente. Rechaza host/base externa, flags desactivados y recursos sin propiedad. B/C usan también red de aplicación internal. Solo fixtures ficticios `.invalid`, entrega simulated y secretos desechables de prueba.

Timeout de componente 35 minutos, cada comando 90–900 segundos según alcance, recolectores cinco minutos. SIGTERM/interrupción termina el grupo del comando y entra en limpieza de recursos propios. La salida normal o por excepción verifica limpieza de contenedores, redes e imágenes propias y conserva los tags preexistentes. Un corte abrupto puede impedir limpieza y artifacts; los runners alojados usan una [VM nueva por job estándar](https://docs.github.com/en/actions/concepts/runners/github-hosted-runners). Sin reporte o limpieza confirmada no hay aceptación. No se promete recuperar evidencia después de destrucción del runner.

## Evidencias

Artifacts por componente `ci-COMPONENT-RUN-ATTEMPT-SHA`; índice `ci-results-RUN-ATTEMPT-SHA`, todos retenidos **14 días**, según autorización de este encargo. SHA es el commit efectivamente probado (merge sintético en PR); cada reporte registra además HEAD, base, URL e intento. No atribuir las pruebas del merge a otro HEAD.

[common.py](../scripts/ci/common.py) y [evidence.py](../scripts/ci/evidence.py) exportan únicamente JSON estructurado, TAP reconstruido sin diagnósticos y PNG declarados por el driver con inputs y textos de contacto enmascarados, más SHA256SUMS. No suben logs brutos, buzones, cuerpos HTTP, tokens/OTP, candidatos/destinos, `.env`, dumps, storage state, HAR, traces o vídeo. Los logs privados solo existen temporalmente en el runner para diagnóstico; no son artifacts. Los checks de saneamiento incluyen fixtures sensibles rechazados. El índice exige artifacts de los cinco componentes para el mismo run/intento/SHA, hashes correctos y limpieza confirmada en jobs aprobados.

### Diagnóstico de fallos de Chromium

El resumen del job `ci/browser` muestra el grupo y los hallazgos estructurados disponibles. Obtiene el identificador del [catálogo versionado](../scripts/ci/browser-cases.json), la categoría de un conjunto cerrado y el código HTTP inesperado como entero 400–599. El resumen puede mostrar solo el grupo cuando el fallo ocurre en la preparación o falta evidencia válida del escenario. Cuando el reporte puede sellarse, el nombre exacto de `ci-browser-RUN-ATTEMPT-SHA` indica dónde buscar `report.json` en **Artifacts** del run correspondiente. La publicación del archivo depende del paso de upload.

Ejemplo sintético:

- Grupo `CARE`
- `CARE04` · `timeout`
- `CARE04` · `unexpected-http` · HTTP 429
- `report.json` del artifact `ci-browser` del run, intento y SHA probados

El [exportador](../scripts/ci/browser_diagnostics.py) reutiliza los resultados y eventos del sandbox. Solo publica campos permitidos y aplica restricciones de formato antes de escribir Markdown. Cuerpos, cabeceras, query strings, diagnósticos, consola, credenciales, identificadores de personas o episodios, mensajes y contenido clínico quedan fuera. Las capturas enmascaradas siguen en el artifact existente. Un problema de lectura del diagnóstico no convierte el resultado original en éxito ni cambia los requisitos de pruebas, aislamiento o evidencia.

En el diagnóstico, distinguir fallo de producto, fallo de una prueba y problema externo de procesamiento. Verificar por separado checks, base, HEAD y merge efectivo, y el intento de los artifacts. Una auditoría de contenido puede reaprovecharse al comprobar que árbol y alcance son idénticos. La evidencia remota se comprueba para la identidad exigida del PR, con auditoría proporcional y la política asíncrona del [flujo de entrega](project-checkpoint.md#flujo-de-desarrollo-y-actualización).

Encargo posterior a #60: [corrección acotada del extractor de nombres ante ReDoS](ci-inventory-security.md). Conserva el catálogo obligatorio, comparación con TAP y formatos de evidencia; no amplía el inventario a nombres dinámicos ni modifica los siete checks.

`ci/required` usa `always()`, depende de la matriz completa y de evidencia. Exige jobs success, índice íntegro y reportes ejecutados/aprobados o no aplicables por la clasificación documental verificada; cualquier fallo, cancelación, omisión, neutral/desconocido o archivo ausente impide aprobar. La conclusión conjunta de la matriz se contrasta además con los cinco reportes individuales. Los artifacts de una suite fallida se intentan conservar, pero nunca convierten esa suite en éxito.

## Verificación y estado

Resultados observados en la [validación](ci-validation.md). Antecedente histórico al cerrar #14: CI-02 permanecía parcial por decisión expresa del usuario: no se admite sustituir el PR exclusivamente documental por una revisión Markdown del PR técnico y no se autoriza abrir otro PR. No se declara aceptación completa de CI-01–06. El [workflow de cualificación explícita](../.github/workflows/ci-qualification.yml) conserva las pruebas negativas y de aislamiento para repetición mediante dispatch una vez integrado, sin ejecutarlas en cada PR. Durante esta entrega tuvo temporalmente trigger de PR para poder validarlo antes de estar en main; se retira al cerrar la cualificación. El [ensayo de pérdida abrupta](../.github/workflows/ci-runner-stop.yml) también queda solo bajo dispatch explícito. Verifica una VM GitHub-hosted, guarda evidencia previa y termina exclusivamente su worker propio; su auditor exige rechazo y no presume limpieza posterior. Sus fallos deliberados no son los checks de aprobación técnica ni deben configurarse como checks requeridos.

Las nueve pruebas de contratos incluyen resultados fallidos, lint/build por código de salida, flags, artifact ausente/alterado, dependencia skipped/cancelled, enlace/fragmento roto y fixtures sensibles. Deben distinguirse ensayos unitarios de estas guardas de fallos inyectados observados en Actions.

Antecedente histórico antes de #15/#16: CI-07 quedaba pendiente. Lectura API inicial: main coincide con la base; Ruleset `Protect main`, ID 25440100, activo, PR obligatorio, cero aprobaciones, resolución de conversaciones, método merge, bloqueo de borrado y force push; sin checks requeridos. No se cambian Rulesets, permisos, Actions settings, secrets ni auto-merge. No se hace merge ni prueba de rechazo de push administrativo.

ADR-029, RN-59–61 y AB-25, SQL 001–005 y sus entradas históricas, clínica y barrera AB-23 permanecen intactos. D1 agrega solo persistencia privada/006 y pruebas PostgreSQL. D2/D3, vínculos nuevos, proveedores y despliegue siguen fuera de alcance.


## Ruta documental y eventos

Optimización propuesta el 11 de noviembre de 2026, base `cca39a5eba46956944bf1a9592c55c16cca1bfe5` (#64 y #65 integrados), sin PR abiertos al iniciar. Los nombres requeridos se contrastaron con Protect main activo: siete contextos de GitHub Actions, política estricta y ningún bypass. Sin cambios de Rulesets ni CodeQL. Esta entrega modifica CI y debe demostrar **modo completo** en Actions; resultados del Draft aún pendientes al publicar.

| Evento o tipo | Antecedente | Comportamiento vigente |
| --- | --- | --- |
| PR abierto, incluso Draft | Matriz completa | Clasificación nueva; documental permitida o completa |
| `synchronize`, varios commits o actualización de rama | Matriz completa | Clasificación de todo el PR y del merge probado |
| PR reabierto | Matriz completa | Clasificación y evidencia nuevas |
| Draft → Ready, sin cambios | Repite matriz | No dispara CI; conserva la validación del contenido |
| `edited`, solo título/cuerpo | #68 ejecutaba reconocimientos `metadata/*`; bloqueo `Expected` reproducido en #71/#72 | Siete jobs `ci/*` reales, clasificación recomputada y seis artifacts nuevos |
| `edited`, cambio de base, con/sin cambio de texto | Matriz completa | Revalida con base/HEAD/merge nuevos, sin reutilizar evidencia ni cancelar otra validación |
| `edited` ambiguo, sin cambios de texto acreditados o con campos desconocidos | Matriz completa | Siete jobs reales; ningún payload permite omitir validación |
| PR exclusivamente documental permitido | Matriz completa | Documentación + contratos/negativos; cuatro constancias de no aplicabilidad |
| PR técnico, mixto o clasificación inválida | Matriz completa | Matriz completa |
| Push/merge a main o `workflow_dispatch` | Matriz completa | Matriz completa, incluso si solo cambia Markdown |

La [allowlist exacta](../scripts/ci/classification.py) contiene 16 rutas humanas de producto, índices e historia: README/NOTES raíz, índice docs, notas de archivo, evidencia clínica bibliográfica, inventario/auditoría documental, estado/checkpoint, visión/roadmap/decisiones/reglas y tres documentos de producto. La búsqueda de consumidores en scripts, workflows, backend y frontend solo encontró validadores que leen esos Markdown; no cargan código, configuración, SQL o fixtures desde ellos. No se permite automáticamente `docs/**/*.md`: los Markdown nuevos, AGENTS/CONTRIBUTING, arquitectura, desarrollo, CI y documentos de seguridad/autorización mantienen modo completo. Un cambio de allowlist modifica scripts CI y por tanto también exige modo completo. Las decisiones protegidas conservan sus validadores actuales.

Cada componente y ambos agregadores recomputan la clasificación desde Git con historial completo, sin API de listado de archivos paginada, título, etiquetas, modo proporcionado por el llamador ni artifacts de clasificación confiados ciegamente. Verifican checkout igual a `GITHUB_SHA` y padres del merge exactamente `[base, head]`; comparan ancestro común→HEAD (todo el PR, no solo el último commit) y base→merge (cambio efectivo). Ambas diferencias deben ser no vacías y contener únicamente rutas permitidas con modo regular no ejecutable. Se representan renombrados como eliminación y alta, comprobando ambos extremos. Eliminaciones/altas/ediciones se clasifican igual; errores de Git, historia ausente, ancestry ambigua, diff vacío, symlinks, modos ejecutables o rutas desconocidas fuerzan `full`. La clasificación no transforma errores en aprobación: las suites completas todavía deben aprobar y la documentación valida SQL/hashes/decisiones.

Los cinco componentes siempre ejecutan un job real para contenido. `ci/docs` ejecuta enlaces/fragmentos locales, referencias ADR/RN/AB, decisiones protegidas, manifiesto/hashes históricos, diff y todos los tests CI offline. En modo `docs`, los otros cuatro ejecutan el clasificador y exportan solamente `report.json` + `SHA256SUMS`: `status:not_applicable`, `suites:[]`, `isolation:[]`, motivo `verified-documentation-only`, inventario de archivos de ambas diferencias e identidad completa. **No** se crea TAP, screenshot, conteo de tests ni historial de ejecución para esas suites. Mantener estos jobs pequeños evita jobs requeridos omitidos condicionalmente y mantiene el contrato de artifacts sin simular pruebas. Node/setup/checkout/upload aún tienen coste; no se instala npm ni se inicia PostgreSQL/Chromium en estas cuatro constancias.

`ci/evidence` y `ci/required` exigen clasificación idéntica a la recomputada, integridad, run/intento/HEAD/base/merge actuales y todos los artifacts. En modo completo solo aceptan suites realmente ejecutadas con las garantías anteriores; en modo documental solo admiten `not_applicable` para esos cuatro componentes y un reporte documental ejecutado/completo. `ci/required` exige además éxito real de la matriz y del agregador en `needs`; una falla, cancelación o job omitido impide aprobar aunque exista un artifact. El índice registra clasificación, estados distintos y retención de 14 días; se conserva el escaneo de datos sensibles. Falta de artifacts, índice obsoleto, clasificación falsa o constancia incompleta falla cerrado.

Todos los eventos, incluidos `edited`, usan grupos por workflow/run/intento y no cancelan otras ejecuciones. Se evita depender del orden de llegada: [GitHub no garantiza el orden y puede reemplazar ejecuciones pendientes de un grupo compartido](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency). La contrapartida es ejecutar cada evento sin deduplicarlo; no se promete ahorro por editar metadatos. Cada run sella su HEAD/base/merge/run/intento; el éxito de un snapshot anterior no acredita el vigente. Antes de integrar deben contrastarse las identidades actuales del PR con checks, CodeQL y artifacts, además de la protección estricta existente.

Referencias de plataforma: [eventos y SHA de merge](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows), [checks omitidos y requisitos estrictos](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks). La evaluación final de eventos/check names pertenece a GitHub y debe comprobarse antes de integrar. Un avance independiente de main exige rama actualizada conforme a la protección estricta; no se promete ejecución automática de PR por cada push ajeno a main. Las ejecuciones manuales no sustituyen por sí mismas la evidencia PR exigida por GitHub. Revisión independiente del diff y siete checks estrictos siguen siendo gates, sin permisos adicionales ni ejecución privilegiada.

### Verificación y coste observable

Los nuevos tests crean repositorios Git nuevos con varios commits/base/merge, archivos técnicos, renombrados, eliminaciones, modos y errores. Un fixture completo ejecuta el runner documental, cuatro constancias reales, sellado, agregador e índice y `ci/required`; después corrompe estados, suites, clasificación, identidad (incluido run/intento), artifacts y `needs` para exigir rechazo. Los negativos anteriores se conservan. No hay DB, navegador, instalación en host ni cambios a recursos habituales en estas pruebas del control de CI.

Como referencia histórica observable, el run [43083226484](https://github.com/japh113/plataformaPsicologia/actions/runs/43083226484) de main `11f5086` duró 8 min 4 s entre creación y actualización final; [42879109619](https://github.com/japh113/plataformaPsicologia/actions/runs/42879109619), 9 min 43 s. Es tiempo de pared (incluye esperas), no minutos facturados ni ahorro demostrado. La ruta documental elimina cuatro suites pesadas; Ready no dispara CI y las ediciones textuales sí repiten la validación pertinente. El ahorro exacto de minutos/créditos requiere runs comparables después de integrar. No se inventa un porcentaje ni se atribuye a la ruta rápida una medición que aún no existe.


## Corrección del bloqueo Expected reproducido en #71 y #72

Base verificada por fetch: `a46c1537b5c3a22727663a5af4e78dd62b9300ce`. Se retira la ruta exclusiva de metadatos, incluido `scripts/ci/events.py` y su job. Nombres y pasos de ejecución/evidencia dejan de depender del payload. `ci/required` exige exactamente las dos dependencias restantes (`checks`, `evidence`) con resultado success y mantiene todas las comprobaciones de reportes, clasificación, identidad, hashes y limpieza. Se conservan permisos de lectura, CodeQL, siete checks obligatorios y seis artifacts con retención de 14 días. Sin cambios administrativos ni de aplicación/SQL.

Las pruebas de eventos verifican título/cuerpo, base, ambigüedad, reapertura, sincronización, apertura, push a main y dispatch contra las expresiones reales del workflow; comprueban nombres, ejecución sin bypass y grupos separados, incluso ante llegada de snapshots en orden inverso. Son pruebas de contrato, no una simulación del scheduler ni del merge box. Se conservan historiales Git reales, la prueba documental de extremo a extremo y los negativos de los consumidores de evidencia.

Verificación local: **53/53 pruebas CI aprobadas**, con Node 24.22.0/Acorn fijado, Python y Git en un contenedor propio nuevo, sin red durante los tests y con checkout de solo lectura. Incluye inventario AST, clasificación documental de extremo a extremo, eventos y negativos de evidencia; YAML sin claves duplicadas, 57 Markdown/1647 enlaces locales, decisiones y SQL/manifiesto/hashes conservados. Sin bases ni demos locales.

Aceptación remota pendiente: publicar un único Draft y comprobar los siete checks, CodeQL aplicable y los seis artifacts del HEAD/base/merge/run/intento final. Después de una ejecución aprobada, editar realmente la descripción sin commit; registrar ambos runs y el HEAD idéntico, siete jobs reales con suites completas para este PR técnico, artifacts nuevos íntegros y ausencia de `Expected`. El Draft sigue bloqueando la integración por su propio estado; comprobar que la puerta de checks está satisfecha sin pasarlo a Ready ni hacer merge. Una evidencia ausente o de otro snapshot no acredita cierre. Si la consulta única encuentra CI en curso, entregar `CI pendiente` conforme a AGENTS y continuar la verificación solo en una intervención posterior solicitada por el propietario.

## Regresión de metadatos tras #67 — propuesta pendiente de aceptación remota

**Antecedente histórico de #68, sustituido por la corrección anterior.** Los mecanismos, límites locales y procedimientos descritos debajo corresponden a aquel corte; no son el contrato ni el procedimiento de aceptación vigentes.

Corte del 13 de noviembre de 2026: fetch de `origin/main` y API coinciden en
`c4270476af6c93678f093b2e8a20e098b80ba224` (#67 integrado), checkout original limpio,
cero PR abiertos y 13 Issues abiertos al iniciar. Protect main consultado de solo
lectura: activo, siete contextos de GitHub Actions, política estricta y cero bypass.
No se modifican Rulesets, CodeQL ni protección de main.

### Hechos, inferencias y alternativa elegida

La API confirma para el HEAD `9756fc09cebf557d567b03e15a0b8f721e095139`:

- [CI #191](https://github.com/japh113/plataformaPsicologia/actions/runs/43475690925)
  y [CI #193](https://github.com/japh113/plataformaPsicologia/actions/runs/43479757647):
  siete jobs `ci/*`, todos success, en suites distintas.
- [CI #192](https://github.com/japh113/plataformaPsicologia/actions/runs/43475733127):
  tres jobs skipped, nombres con expresiones literales, sin expansión de la matriz.
  Se creó a las 17:44:17 UTC, mientras #191 seguía ejecutándose; #191 terminó a
  las 17:45:17 UTC. No fue una validación fallida del contenido.
- El bloqueo `Expected` al pasar a Ready y la recuperación al reabrir son la
  observación aportada por el propietario en [#67](https://github.com/japh113/plataformaPsicologia/pull/67).
  Los endpoints de runs/jobs consultados no conservan el payload completo ni el
  estado histórico del merge box: no demuestran por sí solos la acción `edited`.

GitHub documenta que el [if del job precede a la expansión de la matriz](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idif)
y que [un job omitido puede satisfacer una protección](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-jobs-with-conditions).
Esto explica por qué omitir jobs con nombres estáticos `ci/*` sería inseguro.
La causa interna de selección de suites/contextos de #192 sigue siendo una
hipótesis; no se atribuye un bug interno demostrado al planificador de GitHub.

Alternativas evaluadas:

| Alternativa | Evaluación |
| --- | --- |
| Quitar `edited` | Pierde revalidación de cambio de base; descartada. Los [tipos del evento](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request) y filtros de rama no separan título y base. |
| Conservar omisiones con nombres estáticos requeridos | Un skipped puede ocultar una validación fallida; descartada. |
| Repetir suites en cada edición | Conservadora, pero añade trabajo innecesario y no cumple la optimización solicitada. |
| Otro workflow, dispatch, `pull_request_target` o checks escritos por API | Más superficie, permisos y problemas de asociación al merge. No se necesitan para probar esta propuesta. |
| Ejecutar los jobs con namespace de metadatos y limitar los pasos | Seleccionada como propuesta mínima verificable; elimina el if falso previo a la matriz, conserva un solo workflow y permisos de lectura. Su efecto en la selección remota de checks aún debe demostrarse. |

[events.py histórico](https://github.com/japh113/plataformaPsicologia/blob/a46c1537b5c3a22727663a5af4e78dd62b9300ce/scripts/ci/events.py) acepta solo `edited` con `changes` no vacío,
claves exclusivamente `title`/`body`, objetos con una única clave `from` y tipos
reconocidos. Base, campos desconocidos, formas incompletas, JSON ilegible o evento
desconocido eligen `ci`. El texto del PR nunca se interpreta como código.
El nuevo job `metadata/route` entrega solo el namespace, sin decidir docs/full;
[classification.py](../scripts/ci/classification.py) sigue recomputando ambas
diferencias y los padres del merge en cada consumidor.

Tras la corrección P2-01, `checks` usa `${{ !cancelled() }}` en ambos caminos:
una falla del router no añade una condición implícita de éxito y permite ejecutar
la guarda de rechazo; cancelar el workflow vuelve falsa la condición y permite
detener la matriz obsoleta. Una edición textual no vuelve falsa esa condición
antes de expandir la matriz. GitHub documenta la [reevaluación al cancelar](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-cancellation)
y recomienda [!cancelled() para continuar tras fallo sin impedir cancelación](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#status-check-functions).
Esto es el contrato de la condición, no una cancelación real ya observada con
este delta.

`evidence` y `required` conservan `always()` para intentar reunir evidencia y
registrar rechazo aunque una dependencia falle o se cancele. También conservan
`always()` los pasos de limpieza y upload del camino `ci`, sin iniciar suites
nuevas: se intenta limpiar recursos propios y conservar evidencia disponible,
sin prometer recuperación tras terminación abrupta. Un `checks` cancelado u
omitido no aprueba `ci/required`: su guarda exige éxito del router y el agregador
exige éxito de todas las dependencias y artifacts completos. No se usan nombres
de metadata para sustituir ese rechazo. Todos exigen enrutamiento correcto; las
suites, checkout completo, limpieza y artifacts solo ejecutan en `ci`. El fallback de nombres ante fallo del router es `ci`, con fallo explícito,
nunca aprobación. `ci/required` exige también éxito del router, además de matriz,
índice, identidad y hashes. En metadata solo hay reconocimientos explícitos:
no se ejecuta `run.py`, no se produce `not_applicable`, no se copia evidencia
previa ni se escribe éxito bajo nombres `ci/*`.

La concurrencia aísla **todos** los `edited` mediante run ID antes de interpretar
el payload; así una edición ambigua tampoco cancela trabajo útil. Open/sync/reopen
siguen compartiendo grupo por PR y cancelan validaciones ordinarias obsoletas.
Las validaciones por cambio de base pueden coexistir entre sí y con las del
grupo ordinario; `synchronize` cancela las ordinarias obsoletas del mismo PR,
no los runs aislados de `edited`. La política de concurrencia no cambia con este
delta: no garantiza orden de finalización ni elimina snapshots antiguos.

Cada run valida y sella su propia tupla HEAD/base/merge/run/intento; un éxito de
la base anterior no acredita la nueva. Esas comprobaciones de integridad no
consultan en vivo la base final del PR ni resuelven la selección de checks entre
runs de GitHub. La política estricta exige rama actualizada cuando avanza main,
pero no se toma como prueba universal de un retarget entre bases ya contenidas.
Antes de aceptar se deben contrastar la base/ref, HEAD y merge **vigentes** del
PR con los siete checks, análisis y artifacts del run correspondiente, y repetir
la consulta de identidad antes de integrar si cambia el PR. Una discrepancia o
solo un éxito de otro snapshot bloquea la aceptación; un run metadata no cubre
esa ausencia. La selección efectiva de GitHub al terminar runs concurrentes de
diferentes bases sigue siendo un ensayo crítico pendiente; no se afirma que
una comparación interna de artifacts demuestre esa protección por sí sola.
Draft/Ready no genera runs y no se usa para elegir una conclusión. No se infiere autorización de merge
de un reconocimiento metadata ni se garantiza orden de ejecución.

### Pruebas locales y límites

[test_workflow_events.py](../scripts/ci/test_workflow_events.py) prueba payloads,
entrypoint real del router, fallo cerrado y conexiones estáticas del workflow;
[test-events.cjs](../scripts/ci/test-events.cjs) comprueba únicamente expresiones
de nombres, condiciones y grupos. Las comprobaciones estáticas separan la
condición cancelable de la matriz de los colectores y evitan omitir metadata antes de la expansión. Las unidades de
expresiones cubren router fallido y cancelación como entradas explícitas; además
se ejecutan las guardas reales del YAML para rechazar fallos y outputs ausentes.
Esto no simula la reevaluación del servidor ni la interrupción de un runner.
Las pruebas de clasificación mantienen historiales Git reales y consumidores de evidencia; el negativo del
agregador incluye ahora fallo, omisión y cancelación del router.

`vm.runInNewContext()` no reproduce expansión, publicación, selección de suites
ni branch protection. Las transiciones de estado y resultados anteriores probadas
localmente son contratos del enrutamiento, no una prueba de que GitHub conserve
checks. Un parseo YAML local tampoco valida la semántica del servicio.

En esta máquina Docker no conecta con su daemon y no hay Node Linux en PATH.
El Node existente de Windows es 25.9.0; sirve para unidades de expresiones, pero
el inventario AST exige exactamente Node 24.22.0/Acorn 8.18.0. No se instala ni
suplanta ese runtime, ni se relajan sus guardas. La suite documental de extremo a
extremo, el inventario positivo y las suites funcionales quedan a Actions full.
No se ejecutan bases, demos ni recursos habituales.

Resultado local del HEAD anterior `cebef06`: **30 pruebas aprobadas** de clasificación, contratos negativos y
eventos (9 de eventos), parseo YAML con PyYAML 5.4.1 y validación de los 57 Markdown
y 1614 enlaces mediante `docs.run(origin/main)`, con decisiones/manifiesto/hashes
conservados. No se ejecutan las 24 pruebas de `test_inventory_source.py` ni las dos
pruebas que dependen del inventario positivo y del pipeline documental completo,
por ausencia del runtime fijado. Esto no es una suite completa aprobada.
`git diff --check` pasa; `actionlint` no está instalado.

Delta de auditoría P2-01/P3-01: **31 pruebas locales aprobadas**, incluidas 10 de
eventos; parseo YAML con rechazo de claves duplicadas, 57 Markdown/1618 enlaces y
`git diff --check` correctos. Se mantienen las limitaciones de runtime indicadas:
no se ejecuta la suite completa ni ensayos reales de cancelación/concurrencia.
El cambio de workflow se limita a la condición de `checks`; concurrencia,
limpieza, colectores, permisos y retención permanecen iguales.

### Procedimiento remoto en el único Draft y puerta de aceptación

Evidencia reconsultada del HEAD anterior `cebef06ad69f133135ca405d51d8a69f5afdd4d3`:
[CI #195](https://github.com/japh113/plataformaPsicologia/actions/runs/43483451051)
y CodeQL success; siete `ci/*` success y seis artifacts no expirados, con fechas
de retención de 14 días. Se consultaron metadatos de artifacts; no se descargaron
ni se presenta una verificación nueva de su contenido. [Metadata #196](https://github.com/japh113/plataformaPsicologia/actions/runs/43483529544)
publicó ocho jobs `metadata/*` success y cero artifacts, mientras #195 seguía en
curso. Prueba nombres resueltos en ese HEAD, no metadata después de éxito/fallo
ni cancelación real por synchronize. Ninguno acredita el nuevo commit.

**Estado: P2-01/P3-01 corregidos en la propuesta; aceptación bloqueada hasta
validar el nuevo HEAD y reunir los ensayos remotos críticos.** Un CI verde del
PR técnico no demuestra resuelta la regresión.
Publicar este cambio exige `full`; no se solicita excepción documental. Consultar
una sola vez tras iniciar CI y terminar con `CI pendiente` si continúa. El
propietario debe solicitar la siguiente intervención cuando haya evidencia,
sin mantener agentes activos esperando ni hacer polling.

1. Registrar HEAD/base/merge, run/intento, siete checks success, análisis aplicables
   y artifacts íntegros de 14 días del Draft. El workflow y scripts nuevos deben
   estar en el merge probado. Conservar IDs de cada check y suite, no solo colores.
2. Sin commits, editar título, cuerpo y ambos en operaciones separadas. Para cada
   caso, registrar el run nuevo y sus jobs, HEAD/base/merge antes y después, y los
   checks de HEAD **y del merge**. Deben publicarse ocho reconocimientos metadata
   (router más siete jobs) ejecutados, nombres resueltos, cero suites/artifacts
   nuevos y ninguna cancelación del run de contenido. Los siete `ci/*` vigentes
   deben seguir visibles y exigibles, sin reemplazos skipped ni Expected.
3. Repetir una edición mientras existe validación útil en curso y comprobar su
   no cancelación. Repetir tras validación fallida real: metadata y Draft/Ready no
   pueden convertir el fallo en aceptación. No crear commits vacíos ni inyectar
   fallos funcionales fuera del alcance; si no hay un fallo disponible, registrar
   esta comprobación pendiente y solicitar un ensayo CI acotado por separado.
4. El propietario puede pasar Ready y regresar a Draft sin commits: comprobar
   que no nace CI y que los siete checks conservan sus conclusiones. Este encargo
   entrega Draft; no se hace merge ni transición Ready automática.
5. Para cambio de base, usar solo una base de ensayo autorizada y no alterar
   main: retargetear de vuelta a main, con y sin texto, debe crear validación con
   nueva identidad y clasificación recomputada. Un payload ambiguo no se puede
   fabricar mediante la edición ordinaria de GitHub; queda cubierto localmente
   por el router y requiere un evento real comparable si se observa.
6. Comprobar cancelación real por `synchronize` con un run ordinario aún activo:
   debe interrumpirse su matriz y el run cancelado no debe acreditar el nuevo
   snapshot. Este delta publicado genera synchronize, pero no prueba cancelación
   porque #195 ya terminó. No se crean commits vacíos para provocar solapamiento.
7. Para negativos y carreras que requieran infraestructura experimental, proponer
   una rama y un PR Draft desechables **solo tras autorización separada**: fixture
   de fallo exclusivamente CI, edición de texto y Draft/Ready tras el fallo,
   dos commits CI reales con solapamiento para cancelación y retarget entre bases
   de ensayo para comprobar el run vigente. No tocar main, Rulesets ni aplicación;
   conservar IDs, identidades y conclusiones de cada ensayo. No se abre ni ejecuta
   ese experimento en esta corrección del único #68.
8. Reopen y un commit real autorizado deben crear validaciones nuevas. Push a
   main y dispatch conservan full por contrato, sin hacer push a main ni integrar
   para ensayarlos. Se verifican cuando el propietario autorice esos eventos;
   no se reutiliza evidencia histórica como prueba nueva.

Si un metadata run ejecutado vuelve a ocultar los contextos anteriores, si cambia
el merge efectivo sin validación vigente, o si Ready permite ignorar un fallo,
esta propuesta **no queda aceptada**: conservar Draft, registrar el bloqueo y
revisar el diseño antes de integrar. También quedan como riesgos pendientes de
verificación remota la cancelación antes de publicar outputs del router y la
selección de suites concurrentes. La [documentación de checks requeridos](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)
exige el commit vigente y distingue checks de HEAD y del merge; ningún ensayo
local sustituye esa comprobación. Work debe auditar el HEAD final y el propietario
decidir integración una vez satisfechas todas las puertas.
