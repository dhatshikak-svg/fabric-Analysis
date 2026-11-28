import csv
import io
import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from xml.sax.saxutils import escape

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from PIL import Image, ImageStat, UnidentifiedImageError
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Image as PDFImage, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import DateTime, Float, ForeignKey, Integer, JSON, String, Text, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(ROOT / '.env')
UPLOAD_DIR = BACKEND_DIR / 'uploads'
REPORT_DIR = BACKEND_DIR / 'reports'
DATASET_DIR = ROOT / 'ai-model' / 'dataset'
METRICS_FILE = ROOT / 'ai-model' / 'evaluation' / 'metrics.json'
MODEL_FILE = ROOT / 'ai-model' / 'saved_model' / 'fabric_classifier.pt'
MODEL_CACHE = None
MODEL_CACHE_MTIME = None
MODEL_CACHE_CLASSES = None
DATABASE_URL = os.getenv('DATABASE_URL', f'sqlite:///{(BACKEND_DIR / "fabric_lab.sqlite3").as_posix()}')
MAX_FILE_SIZE = int(os.getenv('MAX_IMAGE_SIZE', str(10 * 1024 * 1024)))
MIN_CONFIDENCE = float(os.getenv('MODEL_MIN_CONFIDENCE', '0.55'))
CATALOG_FILE = ROOT / 'ai-model' / 'fabric_catalog.json'
MODEL_MANIFEST_FILE = MODEL_FILE.with_suffix('.manifest.json')

with CATALOG_FILE.open(encoding='utf-8') as catalog_file:
    FABRIC_CATEGORIES = json.load(catalog_file)['categories']

CATEGORIES_BY_ID = {category['id']: category for category in FABRIC_CATEGORIES}


def resolve_category(value: str) -> Optional[dict]:
    normalized = value.strip().casefold()
    for category in FABRIC_CATEGORIES:
        labels = [category['id'], category['name'], *category.get('aliases', [])]
        if normalized in {label.casefold() for label in labels}:
            return category
    return None


def category_folder(value: str) -> str:
    category = resolve_category(value)
    return category['id'] if category else value.strip().lower()

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
REPORT_DIR.mkdir(parents=True, exist_ok=True)
DATASET_DIR.mkdir(parents=True, exist_ok=True)

engine = create_engine(DATABASE_URL, connect_args={'check_same_thread': False} if DATABASE_URL.startswith('sqlite') else {})
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)

class Base(DeclarativeBase):
    pass

class Sample(Base):
    __tablename__ = 'samples'
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sample_id: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    fabric_category: Mapped[str] = mapped_column(String(30), default='Unknown')
    declared_composition: Mapped[str] = mapped_column(Text, default='')
    supplier_name: Mapped[str] = mapped_column(Text, default='')
    source: Mapped[str] = mapped_column(Text, default='')
    fabric_construction: Mapped[str] = mapped_column(Text, default='')
    weave_structure: Mapped[str] = mapped_column(Text, default='')
    colour: Mapped[str] = mapped_column(Text, default='')
    surface_texture: Mapped[str] = mapped_column(Text, default='')
    yarn_appearance: Mapped[str] = mapped_column(Text, default='')
    hand_feel: Mapped[str] = mapped_column(Text, default='')
    thickness: Mapped[str] = mapped_column(Text, default='')
    drape: Mapped[str] = mapped_column(Text, default='')
    verification_evidence: Mapped[str] = mapped_column(Text, default='')
    verification_status: Mapped[str] = mapped_column(String(60), default='Composition unverified')
    additional_notes: Mapped[str] = mapped_column(Text, default='')
    image_path: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    analysis_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    predicted_class: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    probabilities: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class Analysis(Base):
    __tablename__ = 'analyses'
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    image_path: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(30))
    predicted_class: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    probabilities: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    observations: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class DatasetImage(Base):
    __tablename__ = 'dataset_images'
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    filename: Mapped[str] = mapped_column(String(255), unique=True)
    category: Mapped[str] = mapped_column(String(30))
    sample_id: Mapped[str] = mapped_column(String(100), index=True)
    declared_composition: Mapped[str] = mapped_column(Text, default='')
    verification_source: Mapped[str] = mapped_column(Text, default='')
    verified: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

Base.metadata.create_all(engine)

app = FastAPI(title='Fabric Identification and Validation API', version='1.0.0')
origins = [origin.strip() for origin in os.getenv('CORS_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173').split(',') if origin.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True, allow_methods=['*'], allow_headers=['*'])
app.mount('/media', StaticFiles(directory=UPLOAD_DIR), name='media')
app.mount('/dataset-media', StaticFiles(directory=DATASET_DIR), name='dataset-media')

class SampleUpdate(BaseModel):
    sample_id: str = Field(min_length=1, max_length=100)
    fabric_category: str = 'Unknown'
    declared_composition: str = ''
    supplier_name: str = ''
    source: str = ''
    fabric_construction: str = ''
    weave_structure: str = ''
    colour: str = ''
    surface_texture: str = ''
    yarn_appearance: str = ''
    hand_feel: str = ''
    thickness: str = ''
    drape: str = ''
    verification_evidence: str = ''
    additional_notes: str = ''
    analysis_id: Optional[int] = None
    predicted_class: Optional[str] = None
    confidence: Optional[float] = None
    probabilities: Optional[dict] = None

class DatasetUpdate(BaseModel):
    category: str
    sample_id: str = Field(min_length=1, max_length=100)
    declared_composition: str = ''
    verification_source: str = ''
    verified: bool = False


def load_rgb(data: bytes) -> Image.Image:
    if len(data) > MAX_FILE_SIZE:
        raise HTTPException(413, f'Image exceeds the {MAX_FILE_SIZE // (1024 * 1024)} MB limit.')
    try:
        image = Image.open(io.BytesIO(data))
        if image.format not in {'JPEG', 'PNG'}:
            raise HTTPException(415, 'Unsupported image format. Upload a JPG or PNG image.')
        if image.width * image.height > 25_000_000:
            raise HTTPException(413, 'Image dimensions are too large to process.')
        image.verify()
        image = Image.open(io.BytesIO(data)).convert('RGB')
        return image
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise HTTPException(400, 'The uploaded file is not a valid JPG or PNG image.') from error


def save_image(image: Image.Image, directory: Path = UPLOAD_DIR) -> str:
    filename = f'{uuid.uuid4().hex}.jpg'
    image.save(directory / filename, format='JPEG', quality=94, optimize=True)
    return filename


def observe_image(image: Image.Image) -> list[dict]:
    thumbnail = image.resize((128, 128))
    array = np.asarray(thumbnail, dtype=np.float32)
    luminance = array[:, :, 0] * 0.2126 + array[:, :, 1] * 0.7152 + array[:, :, 2] * 0.0722
    rgb_mean = ImageStat.Stat(thumbnail).mean
    variation = float((np.abs(np.diff(luminance, axis=0)).mean() + np.abs(np.diff(luminance, axis=1)).mean()) / 2)
    return [
        {'label': 'Image dimensions', 'value': f'{image.width} × {image.height} px'},
        {'label': 'Mean RGB appearance', 'value': f'{round(rgb_mean[0])}, {round(rgb_mean[1])}, {round(rgb_mean[2])}'},
        {'label': 'Mean brightness', 'value': f'{float(luminance.mean()):.1f} / 255'},
        {'label': 'Luminance contrast', 'value': f'{float(luminance.std()):.1f} / 255'},
        {'label': 'Local luminance variation', 'value': f'{variation:.1f} / 255'},
    ]


def load_model_instance():
    global MODEL_CACHE, MODEL_CACHE_MTIME, MODEL_CACHE_CLASSES
    import torch
    from torchvision import models, transforms

    model_mtime = MODEL_FILE.stat().st_mtime
    manifest_mtime = MODEL_MANIFEST_FILE.stat().st_mtime
    if MODEL_CACHE is None or MODEL_CACHE_MTIME != (model_mtime, manifest_mtime):
        with MODEL_MANIFEST_FILE.open(encoding='utf-8') as manifest_file:
            manifest = json.load(manifest_file)
        class_ids = manifest.get('classes')
        if (not isinstance(class_ids, list) or not class_ids
                or any(not isinstance(class_id, str) or class_id not in CATEGORIES_BY_ID for class_id in class_ids)
                or len(set(class_ids)) != len(class_ids)):
            raise ValueError('Model manifest contains unknown or duplicate fabric categories.')
        model = models.mobilenet_v3_small(weights=None)
        final_layer = model.classifier[-1]
        model.classifier[-1] = torch.nn.Linear(final_layer.in_features, len(class_ids))
        state = torch.load(MODEL_FILE, map_location='cpu', weights_only=True)
        model.load_state_dict(state)
        model.eval()
        MODEL_CACHE = model
        MODEL_CACHE_CLASSES = class_ids
        MODEL_CACHE_MTIME = (model_mtime, manifest_mtime)
    transform = transforms.Compose([
        transforms.Resize(256),
        transforms.CenterCrop(224),
        transforms.ToTensor(),
        transforms.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
    ])
    return torch, MODEL_CACHE, MODEL_CACHE_CLASSES, transform


def model_status() -> dict:
    if not MODEL_FILE.exists():
        return {'ready': False, 'category_count': len(FABRIC_CATEGORIES),
                'message': 'AI model is not yet trained. Add labelled images under dhatshika/<category-id>/ and run python ai-model/train.py.'}
    try:
        _, _, class_ids, _ = load_model_instance()
        return {'ready': True, 'message': 'Trained model loaded.', 'input_shape': [None, 3, 224, 224],
                'classes': [CATEGORIES_BY_ID[class_id]['name'] for class_id in class_ids],
                'trained_category_count': len(class_ids)}
    except Exception as error:
        return {'ready': False, 'message': f'Trained model could not be loaded: {error}'}


def predict(image: Image.Image):
    if not MODEL_FILE.exists():
        return None
    try:
        torch, model, class_ids, transform = load_model_instance()
    except ImportError as error:
        raise HTTPException(503, 'A trained model is present, but PyTorch or torchvision is unavailable. Install ai-model/requirements.txt in the backend environment.') from error
    except Exception as error:
        raise HTTPException(503, 'A trained model is present but could not be loaded. Check /api/model/status and the installed PyTorch version.') from error
    batch = transform(image.convert('RGB')).unsqueeze(0)
    with torch.inference_mode():
        scores = torch.softmax(model(batch), dim=1)[0].tolist()
    if len(scores) != len(class_ids):
        raise HTTPException(503, 'Model output does not match its saved fabric category manifest.')
    probabilities = {CATEGORIES_BY_ID[class_id]['name']: float(scores[index]) for index, class_id in enumerate(class_ids)}
    best_name = max(probabilities, key=probabilities.get)
    confidence = probabilities[best_name]
    profile = next(category for category in FABRIC_CATEGORIES if category['name'] == best_name)
    return {'predicted_class': best_name, 'category_id': profile['id'], 'confidence': confidence,
            'probabilities': probabilities, 'status': 'ready' if confidence >= MIN_CONFIDENCE else 'uncertain',
            'material_profile': profile}


def sample_dict(sample: Sample) -> dict:
    return {
        column.name: (getattr(sample, column.name).isoformat() if isinstance(getattr(sample, column.name), datetime) else getattr(sample, column.name))
        for column in Sample.__table__.columns
    } | {'image_url': f'/media/{Path(sample.image_path).name}' if sample.image_path else None}


def write_dataset_metadata(db):
    csv_path = DATASET_DIR / 'metadata.csv'
    records = db.scalars(select(DatasetImage).order_by(DatasetImage.id)).all()
    with csv_path.open('w', newline='', encoding='utf-8') as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=['image_filename', 'sample_id', 'fabric_category', 'declared_composition', 'verification_source', 'verified'])
        writer.writeheader()
        for record in records:
            writer.writerow({'image_filename': f'{category_folder(record.category)}/{record.filename}',
                             'sample_id': record.sample_id, 'fabric_category': category_folder(record.category),
                             'declared_composition': record.declared_composition,
                             'verification_source': record.verification_source,
                             'verified': str(record.verified).lower()})


@app.get('/api/health')
def health():
    return {'status': 'ok', 'service': 'fabric-identification-api'}


@app.get('/api/model/status')
def get_model_status():
    return model_status()


@app.get('/api/fabric/categories')
def get_fabric_categories():
    return FABRIC_CATEGORIES


@app.get('/api/model/metrics')
def get_model_metrics():
    if not METRICS_FILE.exists():
        return {'available': False, 'message': 'No model evaluation metrics are available.'}
    try:
        with METRICS_FILE.open(encoding='utf-8') as file:
            return {'available': True, **json.load(file)}
    except (OSError, json.JSONDecodeError):
        raise HTTPException(500, 'Model evaluation metrics could not be read.')


@app.post('/api/analyse')
async def analyse(file: UploadFile = File(...), physical_observations: str = Form('{}')):
    try:
        physical_data = json.loads(physical_observations)
    except json.JSONDecodeError as error:
        raise HTTPException(422, 'Physical observations must be valid JSON.') from error
    physical_options = {
        'hand_feel': {'Soft', 'Medium', 'Rough'},
        'weight': {'Lightweight', 'Medium Weight', 'Heavyweight'},
        'flexibility': {'Flexible', 'Semi-Stiff', 'Stiff'},
        'surface_texture': {'Smooth', 'Textured', 'Coarse'},
    }
    if not isinstance(physical_data, dict) or any(
        not isinstance(key, str) or not isinstance(value, str) for key, value in physical_data.items()
    ) or any(key not in physical_options or value not in physical_options[key]
             for key, value in physical_data.items()):
        raise HTTPException(422, 'One or more physical observations are invalid.')
    image = load_rgb(await file.read())
    filename = save_image(image)
    observations = observe_image(image)
    observations.extend({'label': f'User-reported {key.replace("_", " ")}', 'value': value, 'source': 'user'}
                        for key, value in physical_data.items())
    output = predict(image)
    status = output['status'] if output else 'model_unavailable'
    with SessionLocal() as db:
        record = Analysis(image_path=filename, status=status,
                          predicted_class=output['predicted_class'] if output else None,
                          confidence=output['confidence'] if output else None,
                          probabilities=output['probabilities'] if output else None,
                          observations=observations)
        db.add(record)
        db.commit()
        db.refresh(record)
        return {
            'analysis_id': record.id,
            'status': status,
            'message': 'Unable to confidently identify this fabric. Please capture another photograph or seek manual verification.' if status == 'uncertain' else ('AI model is not yet trained. Please configure the verified fabric dataset and train the model.' if status == 'model_unavailable' else None),
            'predicted_class': output['predicted_class'] if output else None,
            'category_id': output['category_id'] if output else None,
            'confidence': output['confidence'] if output else None,
            'probabilities': output['probabilities'] if output else None,
            'material_profile': output['material_profile'] if output else None,
            'physical_observations': physical_data,
            'observations': observations,
            'image_url': f'/media/{filename}',
            'created_at': record.created_at.isoformat(),
        }


@app.post('/api/samples')
async def create_sample(payload: str = Form(...), file: Optional[UploadFile] = File(None)):
    try:
        data = SampleUpdate.model_validate_json(payload)
    except Exception as error:
        raise HTTPException(422, 'Sample metadata is invalid.') from error
    with SessionLocal() as db:
        if db.scalar(select(Sample).where(Sample.sample_id == data.sample_id)):
            raise HTTPException(409, 'That sample ID already exists.')
        image_path = None
        if file:
            image = load_rgb(await file.read())
            image_path = save_image(image)
        record = Sample(**data.model_dump(), image_path=image_path,
                        verification_status='Composition unverified')
        db.add(record)
        db.commit()
        db.refresh(record)
        return sample_dict(record)


@app.get('/api/samples')
def list_samples():
    with SessionLocal() as db:
        return [sample_dict(sample) for sample in db.scalars(select(Sample).order_by(Sample.created_at.desc())).all()]


@app.get('/api/samples/{sample_pk}')
def get_sample(sample_pk: int):
    with SessionLocal() as db:
        sample = db.get(Sample, sample_pk)
        if not sample:
            raise HTTPException(404, 'Sample not found.')
        return sample_dict(sample)


@app.put('/api/samples/{sample_pk}')
def update_sample(sample_pk: int, payload: SampleUpdate):
    with SessionLocal() as db:
        sample = db.get(Sample, sample_pk)
        if not sample:
            raise HTTPException(404, 'Sample not found.')
        duplicate = db.scalar(select(Sample).where(Sample.sample_id == payload.sample_id, Sample.id != sample_pk))
        if duplicate:
            raise HTTPException(409, 'That sample ID is already in use.')
        preserved = {key: getattr(sample, key) for key in ('analysis_id', 'predicted_class', 'confidence', 'probabilities', 'image_path')}
        for key, value in payload.model_dump().items():
            setattr(sample, key, value)
        for key, value in preserved.items():
            setattr(sample, key, value)
        sample.verification_status = 'Composition unverified'
        db.commit()
        db.refresh(sample)
        return sample_dict(sample)


@app.delete('/api/samples/{sample_pk}')
def delete_sample(sample_pk: int):
    with SessionLocal() as db:
        sample = db.get(Sample, sample_pk)
        if not sample:
            raise HTTPException(404, 'Sample not found.')
        image_path = UPLOAD_DIR / sample.image_path if sample.image_path else None
        db.delete(sample)
        db.commit()
        if image_path:
            image_path.unlink(missing_ok=True)
        return {'deleted': True}


@app.get('/api/history')
def history():
    with SessionLocal() as db:
        entries = db.scalars(select(Analysis).order_by(Analysis.created_at.desc())).all()
        physical_labels = {'hand feel': 'hand_feel', 'weight': 'weight', 'flexibility': 'flexibility', 'surface texture': 'surface_texture'}
        return [{'id': entry.id, 'status': entry.status, 'predicted_class': entry.predicted_class,
                 'confidence': entry.confidence, 'probabilities': entry.probabilities,
                 'material_profile': resolve_category(entry.predicted_class) if entry.predicted_class else None,
                 'physical_observations': {
                     physical_labels[item['label'].removeprefix('User-reported ').casefold()]: item['value']
                     for item in (entry.observations or [])
                     if item.get('source') == 'user'
                     and item['label'].removeprefix('User-reported ').casefold() in physical_labels
                 },
                 'observations': entry.observations, 'image_url': f'/media/{entry.image_path}',
                 'created_at': entry.created_at.isoformat()} for entry in entries]


@app.post('/api/dataset/images')
async def add_dataset_image(file: UploadFile = File(...), category: str = Form(...), sample_id: str = Form(...),
                            declared_composition: str = Form(''), verification_source: str = Form(''), verified: bool = Form(False)):
    category_data = resolve_category(category)
    if not category_data:
        raise HTTPException(422, 'Select a supported fabric category.')
    if not sample_id.strip():
        raise HTTPException(422, 'A physical sample ID is required for leakage-safe grouping.')
    if verified and (not declared_composition.strip() or not verification_source.strip()):
        raise HTTPException(422, 'Verified labels require declared composition and a verification source.')
    image = load_rgb(await file.read())
    filename = f'{uuid.uuid4().hex}.jpg'
    folder = DATASET_DIR / category_data['id']
    folder.mkdir(parents=True, exist_ok=True)
    image.save(folder / filename, format='JPEG', quality=94, optimize=True)
    with SessionLocal() as db:
        record = DatasetImage(filename=filename, category=category_data['name'], sample_id=sample_id.strip(),
                              declared_composition=declared_composition, verification_source=verification_source,
                              verified=verified)
        db.add(record)
        db.commit()
        db.refresh(record)
        write_dataset_metadata(db)
        return {'id': record.id, 'filename': filename, 'category': record.category, 'category_id': category_data['id'], 'sample_id': sample_id.strip(),
                'declared_composition': declared_composition, 'verification_source': verification_source,
                'verified': verified, 'image_url': f'/dataset-media/{category_data["id"]}/{filename}'}


@app.get('/api/dataset/images')
def list_dataset_images():
    with SessionLocal() as db:
        records = db.scalars(select(DatasetImage).order_by(DatasetImage.created_at.desc())).all()
        return [{'id': record.id, 'filename': record.filename, 'category': record.category,
                 'category_id': resolve_category(record.category)['id'] if resolve_category(record.category) else None,
                 'sample_id': record.sample_id, 'declared_composition': record.declared_composition,
                 'verification_source': record.verification_source, 'verified': record.verified,
                 'image_url': f'/dataset-media/{category_folder(record.category)}/{record.filename}'} for record in records]


@app.put('/api/dataset/images/{image_id}')
def update_dataset_image(image_id: int, payload: DatasetUpdate):
    category_data = resolve_category(payload.category)
    if not category_data:
        raise HTTPException(422, 'Select a supported fabric category.')
    if not payload.sample_id.strip():
        raise HTTPException(422, 'A physical sample ID is required for leakage-safe grouping.')
    if payload.verified and (not payload.declared_composition.strip() or not payload.verification_source.strip()):
        raise HTTPException(422, 'Verified labels require declared composition and a verification source.')
    with SessionLocal() as db:
        record = db.get(DatasetImage, image_id)
        if not record:
            raise HTTPException(404, 'Dataset image not found.')
        previous_category = record.category
        if category_folder(previous_category) != category_data['id']:
            old_path = DATASET_DIR / category_folder(previous_category) / record.filename
            new_folder = DATASET_DIR / category_data['id']
            new_folder.mkdir(parents=True, exist_ok=True)
            new_path = new_folder / record.filename
            if old_path.exists():
                old_path.replace(new_path)
        record.category = category_data['name']
        record.sample_id = payload.sample_id.strip()
        record.declared_composition = payload.declared_composition
        record.verification_source = payload.verification_source
        record.verified = payload.verified
        db.commit()
        db.refresh(record)
        write_dataset_metadata(db)
        return {'id': record.id, 'filename': record.filename, 'category': record.category, 'category_id': category_data['id'],
                'sample_id': record.sample_id, 'declared_composition': record.declared_composition,
                'verification_source': record.verification_source, 'verified': record.verified,
                'image_url': f'/dataset-media/{category_data["id"]}/{record.filename}'}


@app.delete('/api/dataset/images/{image_id}')
def delete_dataset_image(image_id: int):
    with SessionLocal() as db:
        record = db.get(DatasetImage, image_id)
        if not record:
            raise HTTPException(404, 'Dataset image not found.')
        image_path = DATASET_DIR / category_folder(record.category) / record.filename
        if image_path.exists():
            image_path.unlink()
        db.delete(record)
        db.commit()
        write_dataset_metadata(db)
        return {'deleted': True}


def build_analysis_report(analysis: Optional[Analysis], sample: Optional[Sample], output_path: Path):
    predicted_class = analysis.predicted_class if analysis else (sample.predicted_class if sample else None)
    confidence = analysis.confidence if analysis else (sample.confidence if sample else None)
    probabilities = analysis.probabilities if analysis else (sample.probabilities if sample else None)
    observations = analysis.observations if analysis else []
    image_name = analysis.image_path if analysis else (sample.image_path if sample else None)
    created_at = analysis.created_at if analysis else (sample.created_at if sample else datetime.now(timezone.utc))
    profile = resolve_category(predicted_class) if predicted_class else None
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=20 * mm, leftMargin=20 * mm, topMargin=18 * mm, bottomMargin=18 * mm)
    styles = getSampleStyleSheet()
    brown = colors.HexColor('#70452f')
    styles.add(ParagraphStyle(name='LabTitle', parent=styles['Title'], textColor=brown, fontName='Helvetica-Bold', fontSize=20, leading=24, spaceAfter=8))
    styles.add(ParagraphStyle(name='SectionTitle', parent=styles['Heading2'], textColor=brown, fontSize=11, leading=14, spaceBefore=12, spaceAfter=5))
    styles.add(ParagraphStyle(name='CellText', parent=styles['BodyText'], fontSize=8, leading=10))
    styles.add(ParagraphStyle(name='HeaderCell', parent=styles['BodyText'], textColor=colors.white, fontName='Helvetica-Bold', fontSize=8, leading=10))

    def cell(value):
        return Paragraph(escape(str(value if value not in (None, '') else 'Not supplied')), styles['CellText'])

    def header_cell(value):
        return Paragraph(escape(str(value)), styles['HeaderCell'])

    table_style = TableStyle([
        ('BACKGROUND', (0, 0), (0, -1), colors.HexColor('#f0e8df')),
        ('TEXTCOLOR', (0, 0), (-1, -1), colors.HexColor('#292d29')),
        ('GRID', (0, 0), (-1, -1), .35, colors.HexColor('#d9d5ca')),
        ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('LEFTPADDING', (0, 0), (-1, -1), 7), ('RIGHTPADDING', (0, 0), (-1, -1), 7),
        ('TOPPADDING', (0, 0), (-1, -1), 6), ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
    ])
    header_style = TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), brown), ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('GRID', (0, 0), (-1, -1), .35, colors.HexColor('#d9d5ca')),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'), ('FONTSIZE', (0, 0), (-1, -1), 8),
        ('LEFTPADDING', (0, 0), (-1, -1), 7), ('RIGHTPADDING', (0, 0), (-1, -1), 7),
        ('TOPPADDING', (0, 0), (-1, -1), 5), ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
    ])
    story = [Paragraph('FABRIC IDENTIFICATION &amp; VALIDATION', styles['LabTitle']),
             Paragraph('AI-assisted textile analysis / composition remains unverified', styles['Normal']), Spacer(1, 8)]
    image_path = UPLOAD_DIR / Path(image_name).name if image_name else None
    if image_path and image_path.is_file():
        story.extend([PDFImage(str(image_path), width=95 * mm, height=65 * mm, kind='proportional'), Spacer(1, 8)])

    story.append(Paragraph('Identification summary', styles['SectionTitle']))
    details = [
        ['Sample ID', sample.sample_id if sample else f'Analysis {analysis.id}'],
        ['Identified material', predicted_class or 'No model prediction'],
        ['Result status', analysis.status if analysis else 'Saved sample'],
        ['Prediction confidence', f'{confidence * 100:.2f}%' if confidence is not None else 'Not available'],
        ['Fibre composition', 'Not established from image; no exact percentages inferred'],
        ['Verification status', sample.verification_status if sample else 'Composition unverified'],
        ['Analysis date and time', created_at.isoformat()],
    ]
    story.append(Table([[cell(key), cell(value)] for key, value in details], colWidths=[48 * mm, 112 * mm], style=table_style))

    story.append(Paragraph('Model prediction probabilities', styles['SectionTitle']))
    probability_rows = [[header_cell('Category'), header_cell('Model probability')]]
    if probabilities:
        probability_rows.extend([[cell(name), cell(f'{float(value) * 100:.2f}%')] for name, value in sorted(probabilities.items(), key=lambda item: item[1], reverse=True)])
    else:
        probability_rows.append([cell('Unavailable'), cell('No trained model prediction')])
    story.append(Table(probability_rows, colWidths=[80 * mm, 80 * mm], repeatRows=1, style=header_style))

    if profile:
        story.append(Paragraph(f'{escape(profile["name"])}: general material reference', styles['SectionTitle']))
        reference_rows = [
            ('Fibre category', profile['fibre_category']), ('Origin', profile['origin']),
            ('Fibre source', profile['source']), ('Typical appearance (not verified from image)', profile['typical_appearance']),
            ('Typical texture (not verified from image)', profile['typical_texture']),
            ('Typical yarn (not verified from image)', profile['typical_yarn']),
            ('Common applications', '; '.join(profile['common_applications'])),
            ('Sustainability context', profile['sustainability_context']),
            ('Similar materials', '; '.join(profile['visually_similar'])),
            ('Additional confirmation tests', '; '.join(profile['confirmation_tests'])),
        ]
        story.append(Table([[cell(key), cell(value)] for key, value in reference_rows], colWidths=[60 * mm, 100 * mm], style=table_style))

    story.append(Paragraph('Image measurements and user-reported observations', styles['SectionTitle']))
    if observations:
        observation_rows = [[header_cell('Evidence source'), header_cell('Observation'), header_cell('Value')]]
        observation_rows.extend([
            [cell('User reported' if item.get('source') == 'user' else 'Image-derived'),
             cell(item.get('label', 'Observation')), cell(item.get('value', 'Not available'))]
            for item in observations
        ])
        story.append(Table(observation_rows, colWidths=[34 * mm, 62 * mm, 64 * mm], repeatRows=1, style=header_style))
    else:
        story.append(Paragraph('No image measurements or manual physical observations are attached.', styles['Normal']))
    story.extend([
        Paragraph('Structure analysis', styles['SectionTitle']),
        Paragraph('The current model classifies fibre categories only. Weave, knit, yarn thickness, hairiness, hand feel, stiffness, thickness and drape have not been identified by this image pipeline.', styles['Normal']),
        Paragraph('Limitations and confirmation', styles['SectionTitle']),
        Paragraph('A photograph cannot establish actual fibre composition or exact fibre percentages. General reference characteristics are not verified properties of the photographed sample. Supplier documentation and appropriate laboratory or physical tests are required to confirm material identity. Model probabilities are not calibrated proof and this system does not detect materials outside its trained classes.', styles['Normal']),
    ])
    doc.build(story)
    output_path.write_bytes(buffer.getvalue())
    return FileResponse(output_path, media_type='application/pdf', filename=output_path.name)


@app.post('/api/reports/{sample_pk}')
def create_report(sample_pk: int):
    with SessionLocal() as db:
        sample = db.get(Sample, sample_pk)
        if not sample:
            raise HTTPException(404, 'Sample not found.')
        analysis = db.get(Analysis, sample.analysis_id) if sample.analysis_id else None
        output_path = REPORT_DIR / f'fabric-report-{sample.id}.pdf'
        return build_analysis_report(analysis, sample, output_path)


@app.post('/api/analysis-reports/{analysis_id}')
def create_analysis_report(analysis_id: int):
    with SessionLocal() as db:
        analysis = db.get(Analysis, analysis_id)
        if not analysis:
            raise HTTPException(404, 'Analysis not found.')
        output_path = REPORT_DIR / f'fabric-analysis-report-{analysis.id}.pdf'
        return build_analysis_report(analysis, None, output_path)
