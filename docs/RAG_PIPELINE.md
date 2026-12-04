# Retrieval pipeline

1. An engineer submits Markdown, plain text, a historical resolution, or a text-based PDF.
2. Express validates field lengths and file sizes. FastAPI verifies PDF signature, page count, encryption status, and extracted text limits. The API redacts common secret patterns before persistence.
3. The worker applies Unicode normalization, strips control characters, and creates chunks of up to 900 characters with a 120-character overlap. Each chunk records organization, document ID, version, ordinal, title, and tags.
4. The query extracts bounded Unicode letter and digit terms and retrieves tenant-matching MongoDB text results. Title terms have a higher weighting than body terms. A tag can further restrict results.
5. The service checks document state and current version for each candidate. The UI cites the source document and exact version.

## Atlas vector search

Configure `ATLAS_VECTOR_INDEX` on the API and worker for Atlas vector retrieval, and create an Atlas vector index on the `knowledgechunks` collection. Set `embedding` to the vector field, and define `orgId` and `tags` as filter fields. Choose the vector dimensions and similarity metric for the embedding model. For the local normalized feature-hash embedding, use 256 dimensions and cosine similarity.

Set `EMBEDDING_MODEL`, `AI_BASE_URL` and `AI_API_KEY` for a compatible hosted embedding provider, or use an embedding-capable local Ollama model. Feature hashing approximates lexical overlap in vector space. The UI labels hashed and semantic results explicitly, and labels text search as lexical. Atlas query errors fall back to local full-text retrieval. When vector indexing is enabled, new indexing jobs require correctly sized vectors in the same order as the inputs. Reindex documents after a model or dimensions change. [Atlas Vector Search documentation](https://www.mongodb.com/docs/atlas/atlas-vector-search/)

## Versioning and retrieval scope

Documents retain version text separately from the searchable active chunks. Replacing a document indexes the new version and removes stale chunks. Deletion removes its versions and chunks. Old reports can retain the bounded excerpt that was available at investigation time. A cited record can expire under telemetry retention or be removed by a document owner. Source links continue to require current membership. Retrieval testing covers lexical hits, document versions, and scope against real MongoDB.
