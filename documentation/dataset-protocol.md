# Dataset protocol

## Unit of independence

The physical swatch is the independent unit, not the photograph. Assign one stable `sample_id` to each physical swatch and reuse it for every view, lighting condition or repeat capture. Do not copy one swatch under multiple IDs. Keep records with conflicting material labels out of the verified training set until resolved.

## Evidence and labels

Use `verified=true` only when a traceable supplier composition declaration, chain-of-custody record or suitable laboratory report supports the category. Record the evidence source and declared composition in the metadata. A visual judgment or model prediction alone is not verification. Store uncertain or unlabeled material as unverified and exclude it from training.

The shared catalog at `ai-model/fabric_catalog.json` defines 30 natural plant-based, animal-based, man-made and blended categories. Use its stable category IDs as directory names and metadata labels (for example `cotton`, `banana`, and `cotton_polyester`). The model is trained only on categories with sufficient labelled data in the project-root `dhatshika/` folder or the verified Dataset-page register. Add future classes to the catalog and add labelled examples before training; output dimensions and inference labels are read from the saved model manifest.

## Capture consistency

Capture representative surface regions with enough detail to show the yarn and interlacement. Record relevant construction, lighting and processing notes. Avoid using near-duplicate crops as independent examples. Include genuine within-class variation across separate swatches rather than many images of one specimen.

## Evaluation and reporting

The trainer requires at least three independently verified physical swatches in every catalog category and groups all images by `sample_id` before assigning train, validation and test splits. This is only enough to produce non-empty splits; it does not establish statistical confidence or production readiness. Collect substantially more independent swatches per class. Review the saved `split_groups` and confusion matrix after training, and report the number of unique swatches per class, collection method, verification basis, split-level results and limitations.

Training uses pretrained MobileNetV3-Small transfer learning with orientation, crop, zoom, brightness and contrast augmentation. The model manifest records class IDs in output-index order. Never reorder or edit a manifest independently of the model weights; retrain after changing the catalog or labels.

Images placed directly in `dhatshika/<category-id>/` are user-labelled, not laboratory-verified. Provide one stable `sample_id` per physical swatch in the Dataset register when multiple photographs show the same swatch. Folder-only photos are grouped by exact file hash, so repeat views under different filenames can leak across splits. Treat metrics from a small folder-only dataset as exploratory and never as confirmation of fibre composition.

The current classifier does not include an outside-class validation set or a calibrated unknown detector. Do not interpret softmax confidence as evidence that a sample belongs to one of the selected fibre classes.
