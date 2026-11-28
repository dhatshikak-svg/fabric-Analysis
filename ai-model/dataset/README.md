# Dataset inputs

The trainer reads images from the project-root `dhatshika/<category-id>/` folders and also reads evidence-verified entries in this directory's `metadata.csv`. Folder labels are user-supplied, not independently verified. The Dataset page records verified entries with composition evidence and a stable `sample_id`.

The trainer creates train, validation and test splits and requires at least three independent image groups per present class. Folder-only images are grouped by exact file hash; for repeat photographs of one swatch, use the Dataset page and reuse its `sample_id`. This minimum supports only a prototype, not a statistically reliable textile identification system.
