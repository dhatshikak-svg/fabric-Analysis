"""Train a transfer-learning classifier from labelled fabric folders and verified dataset records."""
import csv
import hashlib
import json
import random
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, UnidentifiedImageError
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, precision_recall_fscore_support

ROOT = Path(__file__).resolve().parent
PROJECT_ROOT = ROOT.parent
USER_DATASET = PROJECT_ROOT / 'dhatshika'
REGISTERED_DATASET = ROOT / 'dataset'
METADATA = REGISTERED_DATASET / 'metadata.csv'
MODEL_PATH = ROOT / 'saved_model' / 'fabric_classifier.pt'
MODEL_MANIFEST_PATH = ROOT / 'saved_model' / 'fabric_classifier.manifest.json'
METRICS_PATH = ROOT / 'evaluation' / 'metrics.json'
SUPPORTED_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp', '.avif'}
SEED = 37

with (ROOT / 'fabric_catalog.json').open(encoding='utf-8') as catalog_file:
    CATALOG = json.load(catalog_file)['categories']
CLASS_BY_LABEL = {
    label.casefold(): category['id']
    for category in CATALOG
    for label in [category['id'], category['name'], *category.get('aliases', [])]
}
CLASS_NAMES_BY_ID = {category['id']: category['name'] for category in CATALOG}
CLASS_ORDER = [category['id'] for category in CATALOG]

try:
    import pillow_avif
except ImportError:
    pillow_avif = None


def image_hash(path):
    digest = hashlib.sha256()
    with path.open('rb') as image_file:
        for chunk in iter(lambda: image_file.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def valid_image(path):
    if path.suffix.casefold() not in SUPPORTED_EXTENSIONS:
        return False
    try:
        with Image.open(path) as image:
            image.verify()
        return True
    except (UnidentifiedImageError, OSError, ValueError):
        return False


def load_rows():
    examples = []
    skipped = []

    if USER_DATASET.is_dir():
        for class_folder in sorted(path for path in USER_DATASET.iterdir() if path.is_dir()):
            class_id = CLASS_BY_LABEL.get(class_folder.name.casefold())
            if not class_id:
                continue
            for image_path in sorted(class_folder.rglob('*')):
                if not image_path.is_file() or image_path.suffix.casefold() not in SUPPORTED_EXTENSIONS:
                    continue
                if not valid_image(image_path):
                    skipped.append(str(image_path.relative_to(PROJECT_ROOT)))
                    continue
                examples.append({
                    'path': image_path,
                    'category': class_id,
                    'sample_id': f'user:{class_id}:{image_hash(image_path)}',
                    'source': 'user-labelled-folder',
                })

    if METADATA.is_file():
        with METADATA.open(newline='', encoding='utf-8') as file:
            for row in csv.DictReader(file):
                if row.get('verified', '').casefold() != 'true':
                    continue
                if not row.get('declared_composition', '').strip() or not row.get('verification_source', '').strip():
                    continue
                class_id = CLASS_BY_LABEL.get(row.get('fabric_category', '').strip().casefold())
                sample_id = row.get('sample_id', '').strip()
                relative_path = row.get('image_filename', '').strip()
                if not class_id or not sample_id or not relative_path:
                    continue
                image_path = (REGISTERED_DATASET / relative_path).resolve()
                try:
                    image_path.relative_to(REGISTERED_DATASET.resolve())
                except ValueError:
                    continue
                if not image_path.is_file() or not valid_image(image_path):
                    skipped.append(relative_path)
                    continue
                examples.append({
                    'path': image_path,
                    'category': class_id,
                    'sample_id': f'registered:{sample_id}',
                    'source': 'verified-register',
                })

    if skipped:
        print(f'Skipped {len(skipped)} unsupported or unreadable image(s):')
        for image_path in skipped:
            print(f'  {image_path}')
    if not examples:
        raise SystemExit(f'No valid labelled images found. Place images in {USER_DATASET}\\<category-id>\\ or register verified images in the Dataset page.')

    parent = {}

    def find(group):
        parent.setdefault(group, group)
        if parent[group] != group:
            parent[group] = find(parent[group])
        return parent[group]

    def union(first, second):
        first_root = find(first)
        second_root = find(second)
        if first_root != second_root:
            parent[second_root] = first_root

    sample_keys = {}
    duplicate_labels = {}
    for example in examples:
        digest = image_hash(example['path'])
        previous = duplicate_labels.setdefault(digest, example['category'])
        if previous != example['category']:
            raise SystemExit(f'Identical image content has conflicting labels: {example["path"].name}')
        sample_key = f'sample:{example["sample_id"]}'
        image_key = f'image:{digest}'
        union(sample_key, image_key)
        sample_keys[id(example)] = sample_key
    for example in examples:
        example['sample_id'] = find(sample_keys[id(example)])

    class_ids = [class_id for class_id in CLASS_ORDER if any(row['category'] == class_id for row in examples)]
    return examples, class_ids


def grouped_split(examples, class_ids):
    groups_by_class = {class_id: {} for class_id in class_ids}
    sample_categories = {}
    for example in examples:
        sample_id = example['sample_id']
        category = example['category']
        previous = sample_categories.setdefault(sample_id, category)
        if previous != category:
            raise SystemExit(f'Sample {sample_id} has conflicting fabric labels.')
        groups_by_class[category].setdefault(sample_id, []).append(example)

    insufficient = [
        f'{CLASS_NAMES_BY_ID[class_id]} ({len(groups_by_class[class_id])} independent swatches)'
        for class_id in class_ids if len(groups_by_class[class_id]) < 3
    ]
    if insufficient:
        raise SystemExit('At least 3 independently labelled swatches per class are needed for train, validation and test splits: ' + '; '.join(insufficient))

    rng = random.Random(SEED)
    split = {'train': [], 'validation': [], 'test': []}
    for class_id in class_ids:
        groups = list(groups_by_class[class_id].values())
        rng.shuffle(groups)
        test_count = max(1, round(len(groups) * 0.15))
        validation_count = max(1, round(len(groups) * 0.15))
        train_count = len(groups) - test_count - validation_count
        if train_count < 1:
            raise SystemExit(f'Not enough {CLASS_NAMES_BY_ID[class_id]} swatches for independent splits.')
        assignments = {
            'train': groups[:train_count],
            'validation': groups[train_count:train_count + validation_count],
            'test': groups[train_count + validation_count:],
        }
        for split_name, class_groups in assignments.items():
            for group in class_groups:
                split[split_name].extend(group)

    group_sets = [{row['sample_id'] for row in split[name]} for name in ('train', 'validation', 'test')]
    if any(group_sets[left] & group_sets[right] for left, right in ((0, 1), (0, 2), (1, 2))):
        raise RuntimeError('Sample-group leakage detected in split construction.')
    return split


def build_model(torch, models, number_of_classes, pretrained):
    weights = models.MobileNet_V3_Small_Weights.DEFAULT if pretrained else None
    model = models.mobilenet_v3_small(weights=weights)
    for parameter in model.features.parameters():
        parameter.requires_grad = False
    final_layer = model.classifier[-1]
    model.classifier[-1] = torch.nn.Linear(final_layer.in_features, number_of_classes)
    return model


def main():
    try:
        import torch
        from torch.utils.data import DataLoader, Dataset
        from torchvision import models, transforms
    except ImportError as error:
        raise SystemExit('PyTorch and torchvision are required. Run: python -m pip install -r ai-model\\requirements.txt') from error

    class FabricDataset(Dataset):
        def __init__(self, rows, class_ids, training):
            self.rows = rows
            self.labels = {class_id: index for index, class_id in enumerate(class_ids)}
            self.transform = transforms.Compose(
                [
                    transforms.RandomResizedCrop(224, scale=(0.78, 1.0), ratio=(0.85, 1.18)),
                    transforms.RandomHorizontalFlip(),
                    transforms.RandomVerticalFlip(),
                    transforms.RandomRotation(15),
                    transforms.ColorJitter(brightness=0.18, contrast=0.18, saturation=0.14, hue=0.025),
                    transforms.ToTensor(),
                    transforms.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
                ] if training else [
                    transforms.Resize(256),
                    transforms.CenterCrop(224),
                    transforms.ToTensor(),
                    transforms.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
                ],
            )

        def __len__(self):
            return len(self.rows)

        def __getitem__(self, index):
            row = self.rows[index]
            with Image.open(row['path']) as image:
                image = image.convert('RGB')
                tensor = self.transform(image)
            return tensor, self.labels[row['category']]

    random.seed(SEED)
    np.random.seed(SEED)
    torch.manual_seed(SEED)
    torch.set_num_threads(min(4, torch.get_num_threads()))
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(SEED)

    examples, class_ids = load_rows()
    split = grouped_split(examples, class_ids)
    class_names = [CLASS_NAMES_BY_ID[class_id] for class_id in class_ids]
    print('Dataset images:', len(examples))
    print('Images by class:', dict(Counter(CLASS_NAMES_BY_ID[row['category']] for row in examples)))
    print('Images by split:', {name: len(rows) for name, rows in split.items()})
    print('Swatches by split:', {name: len({row['sample_id'] for row in rows}) for name, rows in split.items()})

    device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    model = build_model(torch, models, len(class_ids), pretrained=True)
    model = model.to(device)
    train_dataset = FabricDataset(split['train'], class_ids, training=True)
    eval_datasets = {
        name: FabricDataset(split[name], class_ids, training=False)
        for name in ('train', 'validation', 'test')
    }
    batch_size = min(8, len(train_dataset))
    loaders = {
        'train': DataLoader(train_dataset, batch_size=batch_size, shuffle=True, num_workers=0),
        'validation': DataLoader(eval_datasets['validation'], batch_size=8, shuffle=False, num_workers=0),
        'test': DataLoader(eval_datasets['test'], batch_size=8, shuffle=False, num_workers=0),
        'evaluation_train': DataLoader(eval_datasets['train'], batch_size=8, shuffle=False, num_workers=0),
    }

    counts = Counter(row['category'] for row in split['train'])
    class_weights = torch.tensor(
        [len(split['train']) / (len(class_ids) * counts[class_id]) for class_id in class_ids],
        dtype=torch.float32,
        device=device,
    )
    criterion = torch.nn.CrossEntropyLoss(weight=class_weights)
    optimizer = torch.optim.AdamW(model.classifier.parameters(), lr=1e-3, weight_decay=1e-4)
    epochs = 30
    patience = 6
    best_loss = float('inf')
    best_state = None
    wait = 0
    history = []

    for epoch in range(epochs):
        model.train()
        model.features.eval()
        for parameter in model.features.parameters():
            parameter.requires_grad = False
        running_loss = 0.0
        for images, labels in loaders['train']:
            images, labels = images.to(device), labels.to(device)
            optimizer.zero_grad(set_to_none=True)
            logits = model(images)
            loss = criterion(logits, labels)
            loss.backward()
            optimizer.step()
            running_loss += loss.item() * labels.size(0)
        train_loss = running_loss / len(train_dataset)

        model.eval()
        validation_loss = 0.0
        correct = 0
        seen = 0
        with torch.inference_mode():
            for images, labels in loaders['validation']:
                images, labels = images.to(device), labels.to(device)
                logits = model(images)
                validation_loss += criterion(logits, labels).item() * labels.size(0)
                correct += (logits.argmax(dim=1) == labels).sum().item()
                seen += labels.size(0)
        validation_loss /= max(seen, 1)
        validation_accuracy = correct / max(seen, 1)
        history.append({
            'epoch': epoch + 1,
            'loss': float(train_loss),
            'val_loss': float(validation_loss),
            'val_accuracy': float(validation_accuracy),
        })
        print(f'Epoch {epoch + 1:02d}/{epochs}: train_loss={train_loss:.4f}, validation_loss={validation_loss:.4f}, validation_accuracy={validation_accuracy:.3f}')

        if validation_loss < best_loss:
            best_loss = validation_loss
            best_state = {key: value.detach().cpu().clone() for key, value in model.state_dict().items()}
            wait = 0
        else:
            wait += 1
            if wait >= patience:
                print('Early stopping: validation loss did not improve.')
                break

    if best_state is None:
        raise RuntimeError('Training did not produce a valid model checkpoint.')
    model.load_state_dict(best_state)
    model.eval()

    def evaluate(loader):
        all_labels = []
        all_predictions = []
        all_probabilities = []
        loss_total = 0.0
        with torch.inference_mode():
            for images, labels in loader:
                logits = model(images.to(device))
                labels = labels.to(device)
                loss_total += criterion(logits, labels).item() * labels.size(0)
                probabilities = torch.softmax(logits, dim=1)
                all_labels.extend(labels.cpu().tolist())
                all_predictions.extend(probabilities.argmax(dim=1).cpu().tolist())
                all_probabilities.extend(probabilities.cpu().tolist())
        return {
            'loss': loss_total / max(len(all_labels), 1),
            'accuracy': float(accuracy_score(all_labels, all_predictions)),
            'labels': all_labels,
            'predictions': all_predictions,
            'probabilities': all_probabilities,
        }

    train_metrics = evaluate(loaders['evaluation_train'])
    validation_metrics = evaluate(loaders['validation'])
    test_metrics = evaluate(loaders['test'])
    class_indexes = list(range(len(class_ids)))
    precision, recall, f1, _ = precision_recall_fscore_support(
        test_metrics['labels'], test_metrics['predictions'],
        labels=class_indexes, average='macro', zero_division=0,
    )

    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    torch.save({key: value.detach().cpu() for key, value in model.state_dict().items()}, MODEL_PATH)
    manifest = {
        'classes': class_ids,
        'class_names': class_names,
        'architecture': 'MobileNetV3-Small transfer learning',
        'input_size': 224,
        'normalization': {'mean': [0.485, 0.456, 0.406], 'std': [0.229, 0.224, 0.225]},
        'pretrained_weights': 'MobileNet_V3_Small_Weights.DEFAULT',
    }
    MODEL_MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    results = {
        'available': True,
        'generated_at': datetime.now(timezone.utc).isoformat(),
        'architecture': manifest['architecture'],
        'classes': class_names,
        'class_ids': class_ids,
        'image_count': len(examples),
        'independent_swatches_per_class': {
            CLASS_NAMES_BY_ID[class_id]: len({row['sample_id'] for row in examples if row['category'] == class_id})
            for class_id in class_ids
        },
        'train_accuracy': train_metrics['accuracy'],
        'validation_accuracy': validation_metrics['accuracy'],
        'test_accuracy': test_metrics['accuracy'],
        'train_loss': train_metrics['loss'],
        'validation_loss': validation_metrics['loss'],
        'test_loss': test_metrics['loss'],
        'precision': float(precision),
        'recall': float(recall),
        'f1_score': float(f1),
        'confusion_matrix': confusion_matrix(
            test_metrics['labels'], test_metrics['predictions'], labels=class_indexes,
        ).tolist(),
        'history': history,
        'test_classification_report': classification_report(
            test_metrics['labels'], test_metrics['predictions'],
            labels=class_indexes, target_names=class_names, output_dict=True, zero_division=0,
        ),
        'split_groups': {
            name: sorted({row['sample_id'] for row in rows})
            for name, rows in split.items()
        },
        'dataset_sources': dict(Counter(row['source'] for row in examples)),
        'dataset_caveat': 'Small user-labelled image sets produce exploratory predictions only. Confirm all labels and collect more independent swatches before relying on classification.',
        'unknown_class_detection': 'Not implemented. Softmax scores do not establish that an image is outside the trained classes.',
    }
    METRICS_PATH.parent.mkdir(parents=True, exist_ok=True)
    METRICS_PATH.write_text(json.dumps(results, indent=2), encoding='utf-8')
    print(f'Model saved to {MODEL_PATH}')
    print(f'Classes: {", ".join(class_names)}')
    print(f'Actual held-out test accuracy: {test_metrics["accuracy"]:.4f} ({len(test_metrics["labels"])} test images)')
    print(f'Evaluation saved to {METRICS_PATH}')


if __name__ == '__main__':
    main()
