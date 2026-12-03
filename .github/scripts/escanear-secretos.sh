#!/usr/bin/env bash
set -euo pipefail

# Rutas históricas públicas que el escáner confunde con cadenas Base64.
referencias="(BASELINE = 'resultados/modelado/baseline_descriptivo/20261111T160303732930Z'|COMPARACION = 'resultados/modelado/comparacion_ml/20261107T114151583233Z'|GOLD = 'resultados/gold/contexto_municipal/20261020T153200478279Z')" # pragma: allowlist secret
huellas='\s*"(sha256(_[a-z_]+)?|kmeans-k[2-6]-v[1-9][0-9]*)": "[a-f0-9]{64}",?\s*'
git ls-files -z | xargs -0 detect-secrets-hook --exclude-lines "^($huellas|$referencias)$"
