# Query and model-metadata log hardening — pre-implementation plan

Request URLs can contain API keys and model identifiers are client-supplied. Reproduce query-string leakage with a synthetic marker through the Cloud Code route, then remove raw incoming URL and client-provided model metadata from the selected request and response log lines. Run the relevant loopback fixture and full tests; document that other paths, logs and upstream error bodies are not comprehensively audited. Do not emit or store real secrets.
