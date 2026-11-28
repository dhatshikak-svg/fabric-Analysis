# Fieldwork | Fabric Identification & Validation

A local research app for capturing fabric images, recording sample metadata, maintaining evidence-backed dataset labels, and training an optional image classifier for the 30 categories in `ai-model/fabric_catalog.json`.

**Important:** the project includes user-labelled Banana, Hemp and Jute images in `dhatshika/`, but no model is ready until training completes. These folder labels have not been independently laboratory-verified; the first model is exploratory, not proof of fibre composition.

## Requirements

- Node.js 20.19+ (Node 26 is also supported by the current Vite setup)
- Python 3.10+ for the API
- A current browser; camera permission requires `localhost` or HTTPS
- At least three usable images per labelled category for non-empty train, validation and test splits; substantially more independent swatches are needed for meaningful evaluation

## Run locally (Windows PowerShell)

From the project directory:

```powershell
Copy-Item .env.example .env
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt -r ai-model\requirements.txt
npm install
```

Start the API in one PowerShell terminal:

```powershell
.\.venv\Scripts\Activate.ps1
uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Start the website in a second terminal:

```powershell
npm run dev
```

Open <http://localhost:5173>. FastAPI interactive documentation is at <http://localhost:8000/docs>; health check: <http://localhost:8000/api/health>.

The app initializes `backend/fabric_lab.sqlite3` and creates local upload, report and dataset directories automatically. `backend/uploads/`, `backend/reports/`, SQLite files, dataset images and model artifacts are ignored by Git. Back up these files separately if they are research records.

Optional settings are in `.env.example`: `CORS_ORIGINS`, `DATABASE_URL`, `MAX_IMAGE_SIZE`, `MODEL_MIN_CONFIDENCE`, and the frontend's `VITE_API_BASE_URL`. Restart Vite after changing a `VITE_` variable. The default accepted image limit is 10 MB.

## GitHub Pages deployment

Pushing to `main` builds the frontend with Node.js 20 and deploys `dist/` through GitHub Actions. In the repository's **Settings → Pages**, set the source to **GitHub Actions**. The project site is served from `https://dhatshikak-svg.github.io/fabric-Analysis/`; the Vite base path, router, and generated asset URLs are configured for that subdirectory. The workflow also publishes an SPA fallback so direct links and page refreshes continue to work.

GitHub Pages hosts only the static React frontend; it does not run the Python FastAPI backend. The scanner's image analysis and model status/metrics, sample saving and history, dataset management/uploads, and PDF reports require the backend to be separately hosted. For those features, set the repository Actions variable `VITE_API_BASE_URL` to the hosted API base URL ending in `/api` (for example, `https://api.example.com/api`) and configure the backend's `CORS_ORIGINS` to allow `https://dhatshikak-svg.github.io`. Without a hosted backend, the static informational pages and frontend navigation still work, but API-backed features are unavailable.

## Scanner workflow

1. Open **Scanner** and allow camera access, or use the JPG/PNG upload area.
2. On phones, the rear camera is preferred; use **Switch** to select another camera.
3. Capture, retake or remove an image, then choose **Analyse fabric**.
4. Optionally enter physical characteristics you personally observed. They are stored as user-reported data, not presented as AI-measured properties.
5. Review actual model scores when a trained model is installed. Until then, the report shows the required untrained-model message and only measured image properties (dimensions, mean RGB, brightness, luminance contrast and local luminance variation).
6. Save a sample to retain its photograph and metadata in SQLite. Download a PDF for the analysis immediately or save the sample first.

The observation panel reports pixel measurements only. It does not infer fibre source, weave, yarn type, hand feel, thickness, drape or chemical composition. Model confidence is not a guarantee of correct classification and is not an unknown-material detector. Composition stays **unverified** unless independently supported; a model result never changes that status.

## Verified dataset and training

The trainer reads labelled category folders directly from the project-root `dhatshika/` directory:

```text
dhatshika/
  banana/
  hemp/
  jute/
```

JPG, PNG, WebP and AVIF images are supported. Folder names supply their labels. Folder-only images are grouped by exact file hash; if multiple photos show the same physical swatch, add them through the Dataset page with the same `sample_id` to keep them in one data split. Without those IDs, the held-out test score is exploratory only.

The **Dataset** page can also register JPG/PNG images from the shared 30-category catalog. These are added to training only when `verified=true` and a traceable composition declaration and verification source are recorded. The backend keeps `ai-model/dataset/metadata.csv` synchronized with those records. A trained model includes only the labeled categories present in the data.

Each `sample_id` must represent one physical swatch and must be reused for every photograph of that swatch. Never split photos of the same swatch across train, validation or test. The trainer enforces sample-group splits and rejects conflicting labels for one sample ID. At least three independent image groups per present category are required for non-empty splits; this minimum does not make the evaluation statistically reliable.

Dataset layout:

```text
ai-model/dataset/
  metadata.csv
  banana/<image>.jpg
  hemp/<image>.jpg
  jute/<image>.jpg
```

Metadata columns:

```text
image_filename,sample_id,fabric_category,declared_composition,verification_source,verified
banana/abc.jpg,SWATCH-001,banana,Documented banana-fibre sample,Lab report 123,true
```

Training and inference use PyTorch and torchvision in the same Python environment. Install the CPU model dependencies on Windows and train:

```powershell
python -m pip install -r ai-model\requirements.txt
python ai-model/train.py
```

The first run downloads pretrained MobileNetV3-Small ImageNet weights. Training uses image augmentation, a held-out split and early stopping. It writes `ai-model/saved_model/fabric_classifier.pt`, its class-order manifest, and actual test metrics to `ai-model/evaluation/metrics.json`. Start or restart the API using the same Python environment. The model endpoint reports only trained categories. Inspect the saved metrics and limitations before relying on predictions.

The current folders contain 10 Banana, 17 readable Hemp and 15 Jute images. This small, user-labelled set can support only an exploratory prototype. Add many more diverse, independently grouped and composition-verified swatches before relying on results for other photographs. AVIF images are read through the AVIF plugin; unreadable images are reported and skipped.

## Features and API

- Camera capture with stream cleanup, switching and permission/device error handling
- JPG/PNG upload, preview, remove and drag/drop
- Shared `POST /api/analyse` image pipeline; Pillow RGB conversion and dimension/size validation
- SQLite sample create/list/detail/update/delete and analysis history
- Evidence-aware dataset image create/list/edit/delete and CSV metadata
- Model readiness, catalog categories and persisted evaluation metrics
- PDF report with photograph, model probabilities, material reference, image measurements, user-reported physical observations and limitations

All routes are under `/api`; endpoint details are available at `/docs`:

- `POST /api/analyse`
- `GET /api/fabric/categories`
- `GET /api/model/status`, `GET /api/model/metrics`
- `POST /api/samples`, `GET /api/samples`, `GET /api/samples/{id}`, `PUT /api/samples/{id}`, `DELETE /api/samples/{id}`
- `GET /api/history`
- `POST /api/dataset/images`, `GET /api/dataset/images`, `PUT /api/dataset/images/{id}`, `DELETE /api/dataset/images/{id}`
- `POST /api/reports/{id}` (numeric saved-sample ID)
- `POST /api/analysis-reports/{id}` (numeric analysis ID; no prior sample save required)

## Current research limitations

- Current user folder labels are not independently verified, and the image set is small.
- There is no out-of-distribution model. Softmax scores cannot establish that an image is outside the trained categories.
- Dataset images are stored locally and should not be exposed publicly without an access-control review.
- The homepage's material visuals are illustrative weave studies, not verified reference photographs or training examples. Replace them with documented photographs of the actual swatches before presenting the library as a specimen archive.

## Verification performed

Frontend, training and API validation results are recorded after training; model quality remains limited by the current small image set.
