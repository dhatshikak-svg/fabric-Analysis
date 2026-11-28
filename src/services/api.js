const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api';
export const API_ORIGIN = new URL(API_BASE).origin;

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, options);
  const data = response.headers.get('content-type')?.includes('application/json')
    ? await response.json()
    : await response.blob();
  if (!response.ok) throw new Error(data.detail || data.message || 'The request could not be completed.');
  return data;
}

export const api = {
  analyse: (image, physicalObservations = {}) => {
    const body = new FormData();
    body.append('file', image, image.name || 'fabric-sample.jpg');
    body.append('physical_observations', JSON.stringify(
      Object.fromEntries(Object.entries(physicalObservations).filter(([, value]) => value)),
    ));
    return request('/analyse', { method: 'POST', body });
  },
  getFabricCategories: () => request('/fabric/categories'),
  getModelStatus: () => request('/model/status'),
  getMetrics: () => request('/model/metrics'),
  getSamples: () => request('/samples'),
  createSample: (sample, image) => {
    const body = new FormData();
    body.append('payload', JSON.stringify(sample));
    if (image) body.append('file', image, image.name || 'fabric-sample.jpg');
    return request('/samples', { method: 'POST', body });
  },
  updateSample: (id, sample) => request(`/samples/${id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sample),
  }),
  deleteSample: (id) => request(`/samples/${id}`, { method: 'DELETE' }),
  getHistory: () => request('/history'),
  addDatasetImage: (formData) => request('/dataset/images', { method: 'POST', body: formData }),
  getDatasetImages: () => request('/dataset/images'),
  updateDatasetImage: (id, metadata) => request(`/dataset/images/${id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(metadata),
  }),
  deleteDatasetImage: (id) => request(`/dataset/images/${id}`, { method: 'DELETE' }),
  downloadReport: (id) => request(`/reports/${id}`, { method: 'POST' }),
  downloadAnalysisReport: (id) => request(`/analysis-reports/${id}`, { method: 'POST' }),
};

export { API_BASE };
