#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mode="${1:-test}"
if [[ "$mode" == cleanup && "$#" == 2 ]]; then
  export EPISODE_TEST_RUN_ID="$2"
elif [[ ( "$mode" == test || "$mode" == demo || "$mode" == admission-demo || "$mode" == bilateral-demo || "$mode" == participants-demo || "$mode" == patient-follow-up-demo || "$mode" == patient-projection-demo || "$mode" == accreditation-demo || "$mode" == directory-demo || "$mode" == requests-demo || "$mode" == identity-demo || "$mode" == contact-demo || "$mode" == contact-review ) && "$#" -le 1 ]]; then
  export EPISODE_TEST_RUN_ID
  EPISODE_TEST_RUN_ID="$(cat /proc/sys/kernel/random/uuid)"
else
  echo "Usage: bash scripts/clinical-episodes.sh [test|demo|admission-demo|bilateral-demo|participants-demo|patient-follow-up-demo|patient-projection-demo|accreditation-demo|directory-demo|requests-demo|identity-demo|contact-demo|contact-review|cleanup RUN_UUID]" >&2
  exit 1
fi
[[ "$EPISODE_TEST_RUN_ID" =~ ^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$ ]]
project="psicopanel-episodes-$EPISODE_TEST_RUN_ID"
compose=(docker compose -p "$project" -f compose.episodes-test.yaml)
if [[ "$mode" == contact-review ]]; then compose+=(-f compose.contact-review.yaml); fi
cleanup() {
  # Refuse an unrelated project BEFORE stopping containers or deleting images.
  python3 scripts/episode_images.py validate-state "$project" || return
  "${compose[@]}" --profile demo down --remove-orphans || return
  python3 scripts/episode_images.py cleanup "$project"
}
if [[ "$mode" == cleanup ]]; then
  cleanup
  exit
fi
python3 -B scripts/test_episode_images.py
# Refuse a reused destination BEFORE creating resources or writing to PostgreSQL.
[[ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$project")" ]]
[[ -z "$(docker network ls -q --filter "label=com.docker.compose.project=$project")" ]]
python3 scripts/episode_images.py preflight "$project"
cleanup_on_exit() {
  local result=$?
  trap - EXIT
  if ! cleanup; then result=1; fi
  exit "$result"
}
trap cleanup_on_exit EXIT
"${compose[@]}" build backend frontend
python3 scripts/episode_images.py verify "$project"
"${compose[@]}" up -d --wait db
db_id="$("${compose[@]}" ps -q db)"
[[ "$(docker inspect --format '{{range $path, $options := .HostConfig.Tmpfs}}{{if eq $path "/var/lib/postgresql/data"}}tmpfs{{end}}{{end}}' "$db_id")" == tmpfs ]]
[[ "$(docker inspect --format '{{len .HostConfig.PortBindings}}' "$db_id")" == 0 ]]
network_id="$(docker network ls -q --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.network=database")"
[[ "$(docker network inspect --format '{{.Internal}}' "$network_id")" == true ]]
echo "Verified fresh isolated project: $project (tmpfs, private DB, no DB ports)"
if [[ "$mode" == test ]]; then
  "${compose[@]}" run --rm backend npm run test:episodes
  "${compose[@]}" run --rm backend npm test
  # Existing suites opt into 003 before starting HTTP; all destinations are new.
  "${compose[@]}" run --rm backend npm run test:integration
  "${compose[@]}" --profile demo run --rm --no-deps frontend sh -c 'npm test && npm run lint && npm run build'
  python3 scripts/episode_images.py verify "$project"
elif [[ "$mode" == participants-demo ]]; then
  "${compose[@]}" run --rm -e NODE_ENV=development backend node scripts/create-participants-demo.js
  python3 scripts/episode_images.py verify "$project"
  echo "SQL-only fixture: no API or frontend started"
  echo "Cleanup ONLY this new project: bash scripts/clinical-episodes.sh cleanup $EPISODE_TEST_RUN_ID"
  trap - EXIT
else
  if [[ "$mode" == identity-demo || "$mode" == contact-demo || "$mode" == contact-review ]]; then
    "${compose[@]}" run --rm -e NODE_ENV=development backend node scripts/create-identity-demo.js
  elif [[ "$mode" == accreditation-demo || "$mode" == directory-demo || "$mode" == requests-demo ]]; then
    export D2_ENABLED=true MANUAL_ACCREDITATION_ENABLED=true D3_ENABLED=false
    export RESTRICTED_JWT_SECRET=accreditation-disposable-restricted-key-284391
    export EPISODE_DEMO_PGUSER=consultation_legacy_demo EPISODE_DEMO_PGPASSWORD=disposable_consultation_legacy
    if [[ "$mode" == directory-demo || "$mode" == requests-demo ]]; then export D3_ENABLED=true; fi
    request_flags=()
    if [[ "$mode" == requests-demo ]]; then
      export PUBLIC_CARE_REQUESTS_ENABLED=true FIRST_CONSULTATION_ENABLED=true UNIFIED_CARE_ENABLED=true
      export BILATERAL_ENABLED=true BILATERAL_SECRET=fictitious-bilateral-independent-demo-key-32bytes
      export ADMISSION_ENABLED=true ADMISSION_SECRET=fictitious-admission-independent-demo-key-32bytes
      export BILATERAL_DATABASE_URL=postgres://bilateral_runtime_demo:disposable_bilateral_roles@db:5432/psicopanel_episode_demo
      request_flags=(-e UNIFIED_CARE_ENABLED -e ADMISSION_ENABLED -e PUBLIC_CARE_REQUESTS_ENABLED -e BILATERAL_ENABLED -e BILATERAL_SECRET -e BILATERAL_DATABASE_URL)
    fi
    "${compose[@]}" run --rm -e NODE_ENV=development -e D2_ENABLED -e MANUAL_ACCREDITATION_ENABLED -e D3_ENABLED -e RESTRICTED_JWT_SECRET "${request_flags[@]}" backend node scripts/create-accreditation-demo.js
  elif [[ "$mode" == admission-demo ]]; then
    export BILATERAL_ENABLED=true BILATERAL_SECRET=fictitious-bilateral-independent-demo-key-32bytes
    export UNIFIED_CARE_ENABLED=true
    export ADMISSION_ENABLED=true ADMISSION_SECRET=fictitious-admission-independent-demo-key-32bytes
    "${compose[@]}" run --rm -e NODE_ENV=development -e FIRST_CONSULTATION_ENABLED -e UNIFIED_CARE_ENABLED -e CONSULTATION_CONTINUITY_DEMO -e CONSULTATION_WORKSPACE_DEMO -e CONSULTATION_AGENDA_DEMO -e CONSULTATION_AGENDA_OPERATIONS_DEMO backend node scripts/create-admission-demo.js
    export EPISODE_DEMO_PGUSER=consultation_legacy_demo EPISODE_DEMO_PGPASSWORD=disposable_consultation_legacy
  elif [[ "$mode" == bilateral-demo ]]; then
    export BILATERAL_ENABLED=true BILATERAL_SECRET=fictitious-bilateral-independent-demo-key-32bytes
    "${compose[@]}" run --rm -e NODE_ENV=development backend node scripts/create-bilateral-demo.js
    export EPISODE_DEMO_PGUSER=consultation_legacy_demo EPISODE_DEMO_PGPASSWORD=disposable_consultation_legacy
  elif [[ "$mode" == patient-follow-up-demo ]]; then
    "${compose[@]}" run --rm -e NODE_ENV=development backend node scripts/create-patient-follow-up-demo.js
  elif [[ "$mode" == patient-projection-demo ]]; then
    "${compose[@]}" run --rm -e NODE_ENV=development backend node scripts/create-patient-projection-demo.js
  else
    "${compose[@]}" run --rm -e NODE_ENV=development backend node scripts/create-episode-demo.js
  fi
  "${compose[@]}" --profile demo up -d api
  api_address="$("${compose[@]}" port api 5000)"
  export IDENTITY_DEMO_MODE=false
  if [[ "$mode" == identity-demo || "$mode" == contact-demo || "$mode" == contact-review ]]; then export IDENTITY_DEMO_MODE=true; fi
  export EPISODE_DEMO_API_URL="http://$api_address/api"
  if [[ "$mode" == contact-review ]]; then export EPISODE_DEMO_API_URL="http://api:5000/api"; fi
  "${compose[@]}" --profile demo up -d frontend
  python3 scripts/episode_images.py verify "$project"
  if [[ "$mode" == contact-review ]]; then
    echo "Review UI: private frontend.localhost:5173 via guarded browser harness"
  else
    echo "Demo UI: http://$("${compose[@]}" port frontend 5173)"
  fi
  echo "API: $EPISODE_DEMO_API_URL"
  if [[ "$mode" == directory-demo || "$mode" == requests-demo ]]; then
    echo "Directory: http://$("${compose[@]}" port frontend 5173)/directorio"
    if [[ "$mode" == requests-demo ]]; then
      echo "Professional: elena@directory.invalid. Patient: verificada@requests.invalid."
    else
      echo "Professional: clara@directory.invalid. Reviewer: reviewer@accreditation.invalid."
    fi
  elif [[ "$mode" == accreditation-demo ]]; then
    echo "Reviewer: reviewer@accreditation.invalid. Register a new fictional professional."
  else
    echo "Accounts: a@episodes.invalid, b@episodes.invalid, p@episodes.invalid, q@episodes.invalid"
  fi
  if [[ "$mode" == identity-demo || "$mode" == contact-demo || "$mode" == contact-review ]]; then echo "Identity demo accounts: r@episodes.invalid, admin@identity.invalid, support@identity.invalid"; fi
  if [[ "$mode" == admission-demo || "$mode" == bilateral-demo ]]; then echo "Bilateral/admission demo accounts: bp1@bilateral.invalid (PSI), bq1@bilateral.invalid (PAC), bp2@bilateral.invalid and bq2@bilateral.invalid (third parties)"; fi
  echo "Password (all demo accounts): Episode-Demo-Only-284!"
  echo "Cleanup ONLY this new project: bash scripts/clinical-episodes.sh cleanup $EPISODE_TEST_RUN_ID"
  trap - EXIT
fi
