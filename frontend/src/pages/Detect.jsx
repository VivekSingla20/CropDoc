import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Crosshair,
  Download,
  Flame,
  Images,
  LineChart,
  MapPin,
  RefreshCw,
  ScanLine,
  ShieldCheck,
} from 'lucide-react'
import ImageUploader from '../components/ImageUploader'
import DiagnosisCard from '../components/DiagnosisCard'
import SeverityPanel from '../components/SeverityPanel'
import TreatmentPlan from '../components/TreatmentPlan'
import SpreadRiskPanel from '../components/SpreadRiskPanel'
import FeedbackPanel from '../components/FeedbackPanel'
import TrustPanel from '../components/TrustPanel'
import { useChatPage } from '../context/ChatContext'
import SprayCalculator from '../components/SprayCalculator'
import NearbyOutbreak from '../components/NearbyOutbreak'
import ModelInfoCard from '../components/ModelInfoCard'
import { BatchResults, BatchUploader } from '../components/BatchScan'
import useBatchFiles from '../hooks/useBatchFiles'
import { GlowOrbs, ScanPreviewCard } from '../components/Decor'
import { Spinner, Tabs, Toggle } from '../components/ui'
import { detection, history as historyApi, plots as plotsApi } from '../api/endpoints'
import { readableError } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { needsPredictionReview } from '../utils/prediction'

const LOCATION_KEY = 'cropdoc.location'

const TRUST_POINTS = [
  'Suggests matches for supported crops',
  'Shows a model score and alternatives',
  'Confirm uncertain results before treatment',
]

const MODES = [
  { value: 'single', label: 'One photo' },
  { value: 'batch', label: 'Several photos' },
]

export default function Detect() {
  const { isAuthenticated, user } = useAuth()
  const toast = useToast()

  const [mode, setMode] = useState('single')
  const [file, setFile] = useState(null)
  const [result, setResult] = useState(null)
  // The organic preference the shown result was computed with (the toggle may change afterwards).
  const [resultOrganic, setResultOrganic] = useState(false)
  // Where the shown result was taken (GPS); a typed place is resolved by the server instead.
  const [resultPosition, setResultPosition] = useState(null)
  // Tell the chatbot which diagnosis is on screen (an unrecognised photo gets no disease context).
  useChatPage(
    result && result.trust?.verdict !== 'unknown'
      ? {
          scan_id: result.saved ? result.id : undefined,
          class_name: result.class_name,
          severity_level: result.severity?.level,
          trust_verdict: result.trust?.verdict,
        }
      : result
        ? { scan_id: result.saved ? result.id : undefined, trust_verdict: 'unknown' }
        : null,
  )
  const [analysing, setAnalysing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState(null)

  const {
    items: batchItems,
    problems: batchProblems,
    add: addToBatch,
    remove: removeFromBatch,
    clear: clearBatch,
  } = useBatchFiles()
  const [batchRun, setBatchRun] = useState(null)

  const [location, setLocation] = useState(
    () => localStorage.getItem(LOCATION_KEY) || user?.farm_location || '',
  )
  const [coords, setCoords] = useState(null)
  const [preferOrganic, setPreferOrganic] = useState(false)
  const [notes, setNotes] = useState('')
  const [searchParams] = useSearchParams()
  const [fields, setFields] = useState([])
  // "Scan this field" links arrive with ?field=<id>.
  const [plotId, setPlotId] = useState(() => searchParams.get('field') || '')

  const resultRef = useRef(null)

  // Prefill the location from the farmer's saved profile.
  useEffect(() => {
    if (!location && user?.farm_location) setLocation(user.farm_location)
  }, [user, location])

  useEffect(() => {
    if (location) localStorage.setItem(LOCATION_KEY, location)
  }, [location])

  // The farmer's fields, so a scan can be filed for treatment tracking.
  useEffect(() => {
    if (!isAuthenticated) {
      // Also true while the session is still being restored, so keep any ?field= choice.
      setFields([])
      return undefined
    }
    let active = true
    plotsApi
      .list()
      .then((data) => {
        if (!active) return
        setFields(data.items)
        setPlotId((current) => (data.items.some((field) => field.id === current) ? current : ''))
      })
      .catch(() => active && setFields([]))
    return () => {
      active = false
    }
  }, [isAuthenticated])

  const useMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      toast.warning('This browser cannot share your location. Type a place name instead.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ latitude: position.coords.latitude, longitude: position.coords.longitude })
        toast.success('Using your current location for the weather forecast.')
      },
      () => toast.warning('Location permission denied. Type a place name instead.'),
      { timeout: 10000 },
    )
  }, [toast])

  const analyse = useCallback(async () => {
    if (!file) return
    setAnalysing(true)
    setError(null)
    setResult(null)
    setProgress(0)

    try {
      const data = await detection.predict(
        file,
        {
          location: coords ? undefined : location || undefined,
          latitude: coords?.latitude,
          longitude: coords?.longitude,
          notes: notes || undefined,
          plotId: plotId || undefined,
          preferOrganic,
          includeOverlay: true,
        },
        setProgress,
      )
      setResult(data)
      setResultOrganic(preferOrganic)
      setResultPosition(coords ? { lat: coords.latitude, lon: coords.longitude } : null)
      // Scroll the result into view once it has painted.
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)

      if (needsPredictionReview(data)) {
        toast.warning('Uncertain model result. Review the photo and confirm the diagnosis before acting.')
      } else if (data.trust?.verdict === 'uncertain') {
        toast.warning('Lower certainty than usual - check the symptoms before spraying.')
      } else if (data.trust?.verdict === 'ambiguous') {
        toast.warning(`The model narrowed it to ${data.trust.set_size} possibilities - check the list before spraying.`)
      } else if (data.is_healthy) toast.success('The model matched this photo to a healthy leaf class.')
      else toast.info(`Top model match: ${data.disease} (${data.confidence_pct.toFixed(0)}% model score)`)
    } catch (requestError) {
      setError(readableError(requestError))
    } finally {
      setAnalysing(false)
      setProgress(0)
    }
  }, [file, location, coords, notes, plotId, preferOrganic, toast])

  const reset = useCallback(() => {
    setFile(null)
    setResult(null)
    setError(null)
    setNotes('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const analyseBatch = useCallback(async () => {
    const snapshot = batchItems
    if (!snapshot.length) return
    setAnalysing(true)
    setError(null)
    setBatchRun(null)
    setProgress(0)

    try {
      const data = await detection.predictBatch(
        snapshot.map((item) => item.file),
        {
          location: coords ? undefined : location || undefined,
          latitude: coords?.latitude,
          longitude: coords?.longitude,
          notes: notes || undefined,
          plotId: plotId || undefined,
          preferOrganic,
        },
        setProgress,
      )
      setBatchRun({ items: snapshot, data })
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)

      if (data.failed === 0) toast.success(`Analysed ${data.succeeded} photo${data.succeeded === 1 ? '' : 's'}.`)
      else toast.warning(`${data.succeeded} analysed, ${data.failed} could not be read.`)
    } catch (requestError) {
      setError(readableError(requestError))
    } finally {
      setAnalysing(false)
      setProgress(0)
    }
  }, [batchItems, coords, location, notes, plotId, preferOrganic, toast])

  // Results must always describe the current selection, so any change discards them.
  const addBatchFiles = useCallback(
    (files) => {
      setBatchRun(null)
      addToBatch(files)
    },
    [addToBatch],
  )

  const removeBatchFile = useCallback(
    (id) => {
      setBatchRun(null)
      removeFromBatch(id)
    },
    [removeFromBatch],
  )

  const resetBatch = useCallback(() => {
    setBatchRun(null)
    setError(null)
    clearBatch()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [clearBatch])

  const switchMode = useCallback((next) => {
    setMode(next)
    setError(null)
  }, [])

  const downloadReport = useCallback(async () => {
    if (!result?.saved) return
    try {
      await historyApi.downloadReport(result.id, preferOrganic)
    } catch (requestError) {
      toast.error(readableError(requestError))
    }
  }, [result, preferOrganic, toast])

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Hero */}
      <div className="relative mb-10 rounded-[2rem] sm:mb-14">
        <GlowOrbs />
        <div className="relative grid gap-10 py-6 sm:py-10 lg:grid-cols-2 lg:items-center lg:py-14">
          <div>
            <span className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-leaf-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-leaf-800">
              <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
              AI-assisted diagnosis
            </span>
            <h1 className="font-display text-3xl font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
              Diagnose your crop <span className="text-gradient">in seconds</span>
            </h1>
            <p className="mt-4 max-w-xl text-sm text-slate-600 sm:text-base">
              Upload a clear leaf photo for a possible disease match, an image-based severity estimate
              and general care guidance. Scores are not guarantees; confirm uncertain results before
              treating a crop.
            </p>
            <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
              {TRUST_POINTS.map((point) => (
                <li key={point} className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 sm:text-sm">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-leaf-600" aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
          </div>

          <div className="hidden justify-center lg:flex xl:justify-end">
            <ScanPreviewCard />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* Upload */}
        <div className="card-padded">
          <Tabs tabs={MODES} active={mode} onChange={switchMode} className="mb-4" />

          {mode === 'single' ? (
            <>
              <ImageUploader file={file} onChange={setFile} disabled={analysing} />

              <button
                type="button"
                onClick={analyse}
                disabled={!file || analysing}
                className="btn-primary mt-4 w-full py-3 text-base"
              >
                {analysing ? (
                  <>
                    <Spinner />
                    {progress > 0 && progress < 100 ? `Uploading ${progress}%...` : 'Analysing leaf...'}
                  </>
                ) : (
                  <>
                    <ScanLine className="h-5 w-5" />
                    Analyse leaf
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <BatchUploader
                items={batchItems}
                problems={batchProblems}
                onAdd={addBatchFiles}
                onRemove={removeBatchFile}
                disabled={analysing}
              />

              <button
                type="button"
                onClick={analyseBatch}
                disabled={!batchItems.length || analysing}
                className="btn-primary mt-4 w-full py-3 text-base"
              >
                {analysing ? (
                  <>
                    <Spinner />
                    {progress > 0 && progress < 100
                      ? `Uploading ${progress}%...`
                      : `Analysing ${batchItems.length} photo${batchItems.length === 1 ? '' : 's'}...`}
                  </>
                ) : (
                  <>
                    <Images className="h-5 w-5" />
                    {batchItems.length
                      ? `Analyse ${batchItems.length} photo${batchItems.length === 1 ? '' : 's'}`
                      : 'Analyse photos'}
                  </>
                )}
              </button>
            </>
          )}

          {error && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3.5">
              <p className="text-sm font-medium text-red-800">{error}</p>
              <button
                type="button"
                onClick={mode === 'single' ? analyse : analyseBatch}
                className="btn-secondary mt-2.5 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          )}
        </div>

        {/* Options */}
        <div className="space-y-6">
          <aside className="card-padded h-fit space-y-5">
            <h2 className="section-title text-sm">Scan options</h2>

            <div>
              <label htmlFor="location" className="label">
                Farm location <span className="font-normal text-slate-400">(for weather risk)</span>
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="location"
                    type="text"
                    value={location}
                    onChange={(event) => {
                      setLocation(event.target.value)
                      setCoords(null)
                    }}
                    placeholder="e.g. Ludhiana,IN"
                    className="input pl-9"
                    disabled={analysing}
                  />
                </div>
                <button
                  type="button"
                  onClick={useMyLocation}
                  className="btn-secondary px-3"
                  title="Use my current location"
                  disabled={analysing}
                >
                  <Crosshair className="h-4 w-4" />
                </button>
              </div>
              {coords && (
                <p className="mt-1.5 text-xs text-leaf-700">
                  Using GPS: {coords.latitude.toFixed(3)}, {coords.longitude.toFixed(3)}
                </p>
              )}
              <p className="mt-1.5 text-xs text-slate-500">
                Leave empty to skip the weather-based spread forecast.
              </p>
            </div>

            <Toggle
              id="prefer-organic"
              checked={preferOrganic}
              onChange={setPreferOrganic}
              label="Prefer organic treatment"
              description="Show biological and organic controls first."
            />

            {isAuthenticated && (
              <div>
                <label htmlFor="plot" className="label">
                  Field <span className="font-normal text-slate-400">(to track treatment)</span>
                </label>
                <select
                  id="plot"
                  value={plotId}
                  onChange={(event) => setPlotId(event.target.value)}
                  className="input"
                  disabled={analysing}
                >
                  <option value="">Not filed under a field</option>
                  {fields.map((field) => (
                    <option key={field.id} value={field.id}>
                      {field.name}
                      {field.crop ? ` (${field.crop})` : ''}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-xs text-slate-500">
                  Rescan the same field after spraying to see whether it worked.{' '}
                  <Link to="/fields" className="font-semibold text-leaf-700 hover:underline">
                    {fields.length ? 'Manage fields' : 'Create a field'}
                  </Link>
                </p>
              </div>
            )}

            {isAuthenticated && (
              <div>
                <label htmlFor="notes" className="label">
                  Field note <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <textarea
                  id="notes"
                  rows={2}
                  maxLength={1000}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="e.g. north block, row 4"
                  className="input resize-none"
                  disabled={analysing}
                />
              </div>
            )}

            {!isAuthenticated && (
              <div className="rounded-xl bg-leaf-50 p-3.5 text-xs text-leaf-900">
                <p className="font-semibold">Scanning as a guest</p>
                <p className="mt-1">
                  Your results won&apos;t be saved.{' '}
                  <Link to="/register" className="font-semibold underline">
                    Create a free account
                  </Link>{' '}
                  to keep a history, track your fields and download PDF reports.
                </p>
              </div>
            )}
          </aside>

          <ModelInfoCard />
        </div>
      </div>

      {/* Batch results */}
      {mode === 'batch' && batchRun && (
        <div ref={resultRef} className="mt-10 animate-fade-in space-y-4 scroll-mt-20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-bold text-slate-900">Batch results</h2>
            <button type="button" onClick={resetBatch} className="btn-secondary no-print">
              <RefreshCw className="h-4 w-4" />
              Start a new batch
            </button>
          </div>
          <BatchResults run={batchRun} />
        </div>
      )}

      {/* Results */}
      {mode === 'single' && result && (
        <div ref={resultRef} className="mt-10 animate-fade-in space-y-6 scroll-mt-20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-bold text-slate-900">Diagnosis</h2>
            <div className="flex gap-2 no-print">
              {result.saved && (
                <button type="button" onClick={downloadReport} className="btn-secondary">
                  <Download className="h-4 w-4" />
                  Download report
                </button>
              )}
              <button type="button" onClick={reset} className="btn-secondary">
                <RefreshCw className="h-4 w-4" />
                Scan another
              </button>
            </div>
          </div>

          {result.plot_id && (
            <p className="flex flex-wrap items-center gap-2 rounded-xl bg-leaf-50 px-4 py-3 text-sm text-leaf-900">
              <LineChart className="h-4 w-4" aria-hidden="true" />
              Filed under <strong>{result.plot_name}</strong>.
              <Link to={`/fields/${result.plot_id}`} className="font-semibold underline">
                See the treatment trend
              </Link>
            </p>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-6">
              <DiagnosisCard result={result} />
              <TrustPanel trust={result.trust} />
              {!needsPredictionReview(result) && <SeverityPanel severity={result.severity} />}
            </div>

            <div className="space-y-6">
              {(result.gradcam_image || result.severity_overlay_image) && (
                <section className="card-padded">
                  <h3 className="section-title">
                    <Flame className="h-4 w-4 text-leaf-600" aria-hidden="true" />
                    What the model looked at
                  </h3>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {result.gradcam_image && (
                      <figure className="overflow-hidden rounded-2xl border border-slate-200">
                        <div className="flex items-center gap-2 bg-slate-50 px-3 py-2">
                          <span className="h-2 w-2 rounded-full bg-leaf-500" aria-hidden="true" />
                          <span className="text-xs font-semibold text-slate-700">Grad-CAM heat map</span>
                        </div>
                        <div className="overflow-hidden">
                          <img
                            src={result.gradcam_image}
                            alt="Grad-CAM heat map showing the regions that drove the diagnosis"
                            className="w-full transition-transform duration-500 hover:scale-105"
                          />
                        </div>
                        <figcaption className="px-3 py-2 text-xs text-slate-500">
                          Red areas influenced the diagnosis most.
                        </figcaption>
                      </figure>
                    )}
                    {result.severity_overlay_image && !needsPredictionReview(result) && (
                      <figure className="overflow-hidden rounded-2xl border border-slate-200">
                        <div className="flex items-center gap-2 bg-slate-50 px-3 py-2">
                          <span className="h-2 w-2 rounded-full bg-orange-500" aria-hidden="true" />
                          <span className="text-xs font-semibold text-slate-700">Lesion overlay</span>
                        </div>
                        <div className="overflow-hidden">
                          <img
                            src={result.severity_overlay_image}
                            alt="Detected lesions highlighted in red on the leaf"
                            className="w-full transition-transform duration-500 hover:scale-105"
                          />
                        </div>
                        <figcaption className="px-3 py-2 text-xs text-slate-500">
                          Detected lesions (red) inside the leaf outline (green).
                        </figcaption>
                      </figure>
                    )}
                  </div>
                </section>
              )}

              {result.spread_risk && !needsPredictionReview(result) && (
                <SpreadRiskPanel risk={result.spread_risk} />
              )}

              {!result.is_healthy && !needsPredictionReview(result) && (
                <NearbyOutbreak result={result} position={resultPosition || result.weather?.location} />
              )}
            </div>
          </div>

          {needsPredictionReview(result) ? (
            <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              Treatment guidance is withheld because this result needs review. Retake the photo or
              confirm the diagnosis with a local agricultural expert before treating the crop.
            </p>
          ) : (
            <>
              <TreatmentPlan recommendation={result.recommendation} />
              {!result.is_healthy && (
                <SprayCalculator
                  diseaseClass={result.class_name}
                  severityLevel={result.severity?.level}
                  preferOrganic={resultOrganic}
                  riskScore={result.spread_risk?.applicable === false ? undefined : result.spread_risk?.risk_score}
                />
              )}
            </>
          )}

          <FeedbackPanel
            key={result.id}
            predictionId={result.id}
            predictedClass={result.class_name}
            canRevise={result.saved}
          />
        </div>
      )}
    </div>
  )
}
