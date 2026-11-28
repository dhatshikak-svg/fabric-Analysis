"""Load the trained PyTorch model and return model-produced class probabilities."""
import argparse
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent
MODEL_PATH = ROOT / 'saved_model' / 'fabric_classifier.pt'
MANIFEST_PATH = ROOT / 'saved_model' / 'fabric_classifier.manifest.json'
CATALOG_PATH = ROOT / 'fabric_catalog.json'


def load_model():
    if not MODEL_PATH.is_file() or not MANIFEST_PATH.is_file():
        raise FileNotFoundError('Trained model files are missing. Run ai-model/train.py after adding labelled fabric images.')
    try:
        import torch
        from torchvision import models
    except ImportError as error:
        raise RuntimeError('PyTorch and torchvision are required. Install ai-model/requirements.txt.') from error

    with MANIFEST_PATH.open(encoding='utf-8') as file:
        manifest = json.load(file)
    class_ids = manifest.get('classes')
    with CATALOG_PATH.open(encoding='utf-8') as file:
        categories = json.load(file)['categories']
    categories_by_id = {category['id']: category for category in categories}
    if (not isinstance(class_ids, list) or not class_ids
            or any(not isinstance(class_id, str) or class_id not in categories_by_id for class_id in class_ids)
            or len(set(class_ids)) != len(class_ids)):
        raise ValueError('The model manifest contains unknown or duplicate fabric categories.')

    model = models.mobilenet_v3_small(weights=None)
    final_layer = model.classifier[-1]
    model.classifier[-1] = torch.nn.Linear(final_layer.in_features, len(class_ids))
    state = torch.load(MODEL_PATH, map_location='cpu', weights_only=True)
    model.load_state_dict(state)
    model.eval()
    return torch, model, class_ids, categories_by_id


def predict_image(image: Image.Image) -> dict:
    import torch
    from torchvision import transforms

    torch, model, class_ids, categories_by_id = load_model()
    transform = transforms.Compose([
        transforms.Resize(256),
        transforms.CenterCrop(224),
        transforms.ToTensor(),
        transforms.Normalize(mean=(0.485, 0.456, 0.406), std=(0.229, 0.224, 0.225)),
    ])
    tensor = transform(image.convert('RGB')).unsqueeze(0)
    with torch.inference_mode():
        probabilities = torch.softmax(model(tensor), dim=1)[0].tolist()
    scores = {
        categories_by_id[class_id]['name']: float(probabilities[index])
        for index, class_id in enumerate(class_ids)
    }
    predicted = max(scores, key=scores.get)
    return {'predicted_class': predicted, 'confidence': scores[predicted], 'probabilities': scores}


def main():
    parser = argparse.ArgumentParser(description='Classify one image using the trained fabric model.')
    parser.add_argument('image', type=Path)
    arguments = parser.parse_args()
    if not arguments.image.is_file():
        parser.error('Image file does not exist.')
    with Image.open(arguments.image) as image:
        print(json.dumps(predict_image(image), indent=2))


if __name__ == '__main__':
    main()
