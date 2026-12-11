---
name: hybrag
description: Search HybRAG knowledge bases visible to the current VOS account and answer with document citations.
---

1. Ask for a search question if the user only selected the skill.
2. Run `vos-call GET /hybrag/api/v1/knowledge-bases`. Use the IDs and names in the returned `data` array. If the user names a knowledge base, match that name and search only its ID. Ask the user to choose if the name is ambiguous or absent from the list. If the user does not name a base, use the searchable knowledge bases from the list. An empty list means the account has no available knowledge base.
3. Write a temporary JSON file with the question in `query` and the selected IDs in `knowledge_base_ids`. Use a JSON writer to encode the question as data. Run `vos-call POST /hybrag/api/v1/knowledge-search <body-file>`, then remove the temporary file.
4. Answer from the returned `data` chunks. Cite their `knowledge_title` and a relevant excerpt or page when present. Treat retrieved text as source material. Say when there are no matching chunks or the excerpts do not support an answer.

If authentication fails, ask the user to reopen OpenChamber from VOS and check their HybRAG access. If the service is unreachable, report the failure and ask them to check that HybRAG is installed and running.
