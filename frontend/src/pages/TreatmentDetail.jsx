import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Droplets, Microscope, Thermometer, TrendingDown, Wind } from 'lucide-react'
import { treatments as treatmentsApi } from '../api/endpoints'
import { useChatPage } from '../context/ChatContext'
import { readableError } from '../api/client'
import TreatmentPlan from '../components/TreatmentPlan'
import { ErrorBlock, LoadingBlock, Pill, Toggle } from '../components/ui'
import { GlowOrbs, DotGrid } from '../components/Decor'
import { PATHOGEN_LABELS, PATHOGEN_STYLES, SEVERITY_LEVELS, severityStyle } from '../utils/format'

export default function TreatmentDetail() {
  const { className } = useParams()
  useChatPage({ class_name: className })
  const [searchParams] = useSearchParams()
  const [entry, setEntry] = useState(null)
  const [plan, setPlan] = useState(null)
  // A link from a saved scan passes ?severity= so the plan matches that scan.
  const [severity, setSeverity] = useState(() =>
    SEVERITY_LEVELS.includes(searchParams.get('severity')) ? searchParams.get('severity') : 'Moderate',
  )
  const [preferOrganic, setPreferOrganic] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    async function load() {
      setLoading(true)
      setError(null)
      try {
        setEntry(await treatmentsApi.detail(className))
      } catch (requestError) {
        setError(readableError(requestError))
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [className])

  useEffect(() => {
    if (!entry) return undefined
    let cancelled = false
    treatmentsApi
      .recommendation(className, severity, preferOrganic)
      .then((data) => !cancelled && setPlan(data))
      .catch(() => !cancelled && setPlan(null))
    return () => {
      cancelled = true
    }
  }, [entry, className, severity, preferOrganic])

  if (loading) return <LoadingBlock label="Loading disease details..." className="py-24" />
  if (error) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <ErrorBlock message={error} />
        <Link to="/treatments" className="btn-secondary mt-4">
          <ArrowLeft className="h-4 w-4" />
          Back to the library
        </Link>
      </div>
    )
  }
  if (!entry) return null

  const conditions = entry.favourable_conditions
  const style = severityStyle(severity)

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <Link to="/treatments" className="btn-ghost mb-4 -ml-2">
        <ArrowLeft className="h-4 w-4" />
        Disease library
      </Link>

      {/* Header */}
      <header className="card-padded relative overflow-hidden">
        <DotGrid />
        <GlowOrbs />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium uppercase tracking-wide text-leaf-700">{entry.crop}</p>
            <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {entry.disease}
            </h1>
            {entry.scientific_name && (
              <p className="mt-1 flex items-center gap-1.5 text-sm italic text-slate-500">
                <Microscope className="h-3.5 w-3.5" aria-hidden="true" />
                {entry.scientific_name}
              </p>
            )}
          </div>
          <Pill className={PATHOGEN_STYLES[entry.pathogen_type]}>
            {PATHOGEN_LABELS[entry.pathogen_type]}
          </Pill>
        </div>

        <p className="relative mt-4 text-sm leading-relaxed text-slate-700">{entry.summary}</p>

        <div className="relative mt-4 flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">Spread rate</p>
            <p className="font-semibold capitalize text-slate-800">
              {entry.spread_rate.replace('_', ' ')}
            </p>
          </div>
          <div className="flex items-start gap-1.5">
            <TrendingDown className="mt-0.5 h-4 w-4 text-red-500" aria-hidden="true" />
            <div>
              <p className="text-xs text-slate-500">Potential yield loss</p>
              <p className="font-semibold text-slate-800">{entry.yield_loss_pct}</p>
            </div>
          </div>
        </div>
      </header>

      {/* Symptoms */}
      {entry.symptoms?.length > 0 && (
        <section className="card-padded mt-6">
          <h2 className="section-title">What to look for</h2>
          <ul className="mt-3 space-y-2">
            {entry.symptoms.map((symptom) => (
              <li key={symptom} className="flex items-start gap-2.5 text-sm text-slate-700">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-400" aria-hidden="true" />
                {symptom}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Weather envelope */}
      {conditions && (
        <section className="card-padded mt-6">
          <h2 className="section-title">Conditions that favour it</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Thermometer className="h-3.5 w-3.5" /> Optimum temperature
              </p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {conditions.temp_opt_min_c}–{conditions.temp_opt_max_c}°C
              </p>
              <p className="text-xs text-slate-500">
                survives {conditions.temp_min_c}–{conditions.temp_max_c}°C
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Droplets className="h-3.5 w-3.5" /> Humidity needed
              </p>
              <p className="mt-1 text-lg font-bold text-slate-900">{conditions.humidity_min_pct}%+</p>
              <p className="text-xs text-slate-500">
                {conditions.leaf_wetness_hours > 0
                  ? `${conditions.leaf_wetness_hours} h leaf wetness`
                  : 'no free water needed'}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Wind className="h-3.5 w-3.5" /> Spread by
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {[conditions.rain_driven && 'rain splash', conditions.wind_dispersed && 'wind']
                  .filter(Boolean)
                  .join(', ') || 'contact / vector'}
              </p>
            </div>
          </div>
          {conditions.notes && (
            <p className="mt-3 rounded-xl bg-sky-50 p-3 text-xs leading-relaxed text-sky-900">
              {conditions.notes}
            </p>
          )}
        </section>
      )}

      {/* Severity selector -> live plan */}
      <section className="card-padded mt-6">
        <h2 className="section-title">Get a treatment plan</h2>
        <p className="mt-1 text-sm text-slate-600">
          The plan changes with how advanced the infection is.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <div className="segmented">
            {SEVERITY_LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setSeverity(level)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition-all ${
                  severity === level ? `${severityStyle(level).solid} text-white shadow-sm` : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {level}
              </button>
            ))}
          </div>

          <Toggle
            id="detail-organic"
            checked={preferOrganic}
            onChange={setPreferOrganic}
            label="Prefer organic"
          />
        </div>

        <p className={`mt-3 rounded-xl p-2.5 text-xs ${style.bg} ${style.text}`}>
          Showing the plan for a <strong>{severity.toLowerCase()}</strong> infection.
        </p>
      </section>

      {plan && (
        <div className="mt-6">
          <TreatmentPlan recommendation={plan} />
        </div>
      )}
    </div>
  )
}
