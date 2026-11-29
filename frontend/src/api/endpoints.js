import client from './client'

/** Every backend call the UI makes, in one place. */

// ---------------------------------------------------------------- system
export const system = {
  health: () => client.get('/health').then((r) => r.data),
  model: () => client.get('/model').then((r) => r.data),
}

// ---------------------------------------------------------------- auth
export const auth = {
  register: (payload) => client.post('/auth/register', payload).then((r) => r.data),
  login: (email, password) => client.post('/auth/login', { email, password }).then((r) => r.data),
  me: () => client.get('/auth/me').then((r) => r.data),
  updateProfile: (payload) => client.patch('/auth/me', payload).then((r) => r.data),
  changePassword: (currentPassword, newPassword) =>
    client
      .post('/auth/change-password', { current_password: currentPassword, new_password: newPassword })
      .then((r) => r.data),
}

// ---------------------------------------------------------------- detection
export const detection = {
  /**
   * Analyse one leaf image.
   * @param {File} file
   * @param {object} options - location, latitude, longitude, notes, preferOrganic...
   * @param {(percent:number)=>void} [onUploadProgress]
   */
  predict: (file, options = {}, onUploadProgress) => {
    const form = new FormData()
    form.append('file', file)
    if (options.location) form.append('location', options.location)
    if (options.latitude != null) form.append('latitude', String(options.latitude))
    if (options.longitude != null) form.append('longitude', String(options.longitude))
    if (options.notes) form.append('notes', options.notes)
    if (options.plotId) form.append('plot_id', options.plotId)
    form.append('prefer_organic', String(Boolean(options.preferOrganic)))
    form.append('include_gradcam', String(options.includeGradcam !== false))
    form.append('include_overlay', String(Boolean(options.includeOverlay)))
    form.append('top_k', String(options.topK ?? 3))

    return client
      .post('/predict', form, {
        onUploadProgress: (event) => {
          if (onUploadProgress && event.total) {
            onUploadProgress(Math.round((event.loaded * 100) / event.total))
          }
        },
      })
      .then((r) => r.data)
  },

  predictBatch: (files, options = {}, onUploadProgress) => {
    const form = new FormData()
    files.forEach((file) => form.append('files', file))
    if (options.location) form.append('location', options.location)
    if (options.latitude != null) form.append('latitude', String(options.latitude))
    if (options.longitude != null) form.append('longitude', String(options.longitude))
    if (options.notes) form.append('notes', options.notes)
    if (options.plotId) form.append('plot_id', options.plotId)
    form.append('prefer_organic', String(Boolean(options.preferOrganic)))
    form.append('include_gradcam', String(Boolean(options.includeGradcam)))
    return client
      .post('/predict/batch', form, {
        onUploadProgress: (event) => {
          if (onUploadProgress && event.total) {
            onUploadProgress(Math.round((event.loaded * 100) / event.total))
          }
        },
      })
      .then((r) => r.data)
  },

  classes: () => client.get('/predict/classes').then((r) => r.data),
}

// ---------------------------------------------------------------- treatments
export const treatments = {
  list: (params = {}) => client.get('/treatments', { params }).then((r) => r.data),
  crops: () => client.get('/treatments/crops').then((r) => r.data),
  search: (q, limit = 20) => client.get('/treatments/search', { params: { q, limit } }).then((r) => r.data),
  detail: (className) => client.get(`/treatments/${encodeURIComponent(className)}`).then((r) => r.data),
  recommendation: (className, severityLevel = 'Moderate', preferOrganic = false, confidence) =>
    client
      .get(`/treatments/${encodeURIComponent(className)}/recommendation`, {
        params: { severity_level: severityLevel, prefer_organic: preferOrganic, confidence },
      })
      .then((r) => r.data),
}

// ---------------------------------------------------------------- weather
export const weather = {
  status: () => client.get('/weather/status').then((r) => r.data),
  current: (params) => client.get('/weather', { params }).then((r) => r.data),
  risk: (params) => client.get('/weather/risk', { params }).then((r) => r.data),
}

// ---------------------------------------------------------------- history
export const history = {
  list: (params = {}) => client.get('/history', { params }).then((r) => r.data),
  get: (id) => client.get(`/history/${id}`).then((r) => r.data),
  remove: (id) => client.delete(`/history/${id}`).then((r) => r.data),
  /** The stored photo as a Blob. An <img src> cannot send the bearer token, so it goes through axios. */
  image: (id) => client.get(`/history/${id}/image`, { responseType: 'blob' }).then((r) => r.data),

  /** Downloads are fetched as blobs so the Authorization header is sent. */
  downloadReport: async (id, preferOrganic = false) => {
    const response = await client.get(`/history/${id}/report.pdf`, {
      params: { prefer_organic: preferOrganic },
      responseType: 'blob',
    })
    triggerDownload(response.data, `diagnosis-${id.slice(0, 8)}.pdf`)
  },

  exportCsv: async () => {
    const response = await client.get('/history/export.csv', { responseType: 'blob' })
    triggerDownload(response.data, 'crop-scan-history.csv')
  },
}

// ---------------------------------------------------------------- fields (treatment tracking)
const utcOffset = () => -new Date().getTimezoneOffset()

export const plots = {
  list: () => client.get('/plots', { params: { utc_offset_minutes: utcOffset() } }).then((r) => r.data),
  get: (id) =>
    client.get(`/plots/${id}`, { params: { utc_offset_minutes: utcOffset() } }).then((r) => r.data),
  create: (payload) => client.post('/plots', payload).then((r) => r.data),
  update: (id, payload) => client.patch(`/plots/${id}`, payload).then((r) => r.data),
  remove: (id) => client.delete(`/plots/${id}`).then((r) => r.data),
  addTreatment: (id, payload) => client.post(`/plots/${id}/treatments`, payload).then((r) => r.data),
  removeTreatment: (id, treatmentId) =>
    client.delete(`/plots/${id}/treatments/${treatmentId}`).then((r) => r.data),
  /** File a scan under a field; `plotId = null` removes it. */
  assignScan: (scanId, plotId) =>
    client.put(`/history/${scanId}/plot`, { plot_id: plotId || null }).then((r) => r.data),
}

// ---------------------------------------------------------------- outbreaks
export const outbreaks = {
  map: (params = {}) => client.get('/outbreaks/map', { params }).then((r) => r.data),
  alerts: (params = {}) => client.get('/outbreaks/alerts', { params }).then((r) => r.data),
}

// ---------------------------------------------------------------- spray calculator
export const spray = {
  plan: (payload, config) => client.post('/spray/plan', payload, config).then((r) => r.data),
}

// ---------------------------------------------------------------- active learning
export const learning = {
  reviewQueue: (limit = 5) => client.get('/learning/review-queue', { params: { limit } }).then((r) => r.data),
  summary: () => client.get('/learning/summary').then((r) => r.data),
}

// ---------------------------------------------------------------- chatbot
export const chat = {
  status: () => client.get('/chat/status').then((r) => r.data),
  /** payload: { message, language, history, scan_id, plot_id, class_name, severity_level, page } */
  send: (payload) => client.post('/chat', payload, { timeout: 45000 }).then((r) => r.data),
}

// ---------------------------------------------------------------- dashboard
export const dashboard = {
  // The offset lets the server count scans per *local* day (IST is +330 minutes).
  get: (days = 30) =>
    client
      .get('/dashboard', { params: { days, utc_offset_minutes: -new Date().getTimezoneOffset() } })
      .then((r) => r.data),
}

// ---------------------------------------------------------------- feedback
export const feedback = {
  submit: (payload) => client.post('/feedback', payload).then((r) => r.data),
  summary: () => client.get('/feedback/summary').then((r) => r.data),
}

/** Save a blob to the user's device. */
function triggerDownload(blob, filename) {
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.URL.revokeObjectURL(url)
}

export default {
  system,
  auth,
  detection,
  treatments,
  weather,
  history,
  dashboard,
  feedback,
  plots,
  outbreaks,
  spray,
  learning,
  chat,
}
