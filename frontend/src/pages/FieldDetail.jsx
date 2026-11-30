import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useChatPage } from '../context/ChatContext'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CalendarPlus,
  Pencil,
  Plus,
  ScanLine,
  SprayCan,
  Trash2,
} from 'lucide-react'
import { plots as plotsApi, treatments as treatmentsApi } from '../api/endpoints'
import { readableError } from '../api/client'
import { useToast } from '../context/ToastContext'
import { EmptyState, ErrorBlock, LoadingBlock, SeverityBadge, Spinner } from '../components/ui'
import { TREND_STYLES, formatDate, formatDateTime } from '../utils/format'
import { downloadCalendar } from '../utils/calendar'

const todayLocal = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD in the farmer's timezone

function dayStart(isoDay) {
  const [y, m, d] = isoDay.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

export default function FieldDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()

  const [field, setField] = useState(null)
  useChatPage(field ? { plot_id: id } : null)
  const [error, setError] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [products, setProducts] = useState([])
  const [spray, setSpray] = useState({ date: todayLocal(), product: '', notes: '' })
  const [savingSpray, setSavingSpray] = useState(false)
  const [editing, setEditing] = useState(false)
  const [edit, setEdit] = useState({ name: '', notes: '' })
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    setError(null)
    plotsApi
      .get(id)
      .then(setField)
      .catch((requestError) => {
        if (requestError?.response?.status === 404) setNotFound(true)
        else setError(readableError(requestError))
      })
  }, [id])

  useEffect(load, [load])

  const latestClass = field?.trend?.latest?.class_name
  useEffect(() => {
    if (!latestClass) return
    treatmentsApi
      .detail(latestClass)
      .then((entry) =>
        setProducts([...(entry.chemical || []), ...(entry.biological_organic || [])].map((p) => p.name)),
      )
      .catch(() => setProducts([]))
  }, [latestClass])

  const chart = useMemo(() => {
    const points = (field?.trend?.points || [])
      .filter((p) => !p.excluded_reason && p.created_at)
      .map((p) => ({ t: new Date(p.created_at).getTime(), pct: p.severity_percentage, label: p.label }))
    const sprays = (field?.treatments || []).map((t) => ({ t: dayStart(t.date), product: t.product }))
    return { points, sprays }
  }, [field])

  const addSpray = async (event) => {
    event.preventDefault()
    if (!spray.product.trim()) {
      toast.warning('Enter the product you sprayed.')
      return
    }
    if (spray.date > todayLocal()) {
      toast.warning('The spray date cannot be in the future.')
      return
    }
    setSavingSpray(true)
    try {
      await plotsApi.addTreatment(id, {
        date: spray.date,
        product: spray.product.trim(),
        notes: spray.notes.trim() || null,
      })
      setSpray({ date: todayLocal(), product: '', notes: '' })
      toast.success('Spray logged. Rescan this field in about a week.')
      load()
    } catch (requestError) {
      toast.error(readableError(requestError))
    } finally {
      setSavingSpray(false)
    }
  }

  const removeSpray = async (treatmentId) => {
    try {
      await plotsApi.removeTreatment(id, treatmentId)
      load()
    } catch (requestError) {
      toast.error(readableError(requestError))
    }
  }

  const saveEdit = async (event) => {
    event.preventDefault()
    if (!edit.name.trim()) {
      toast.warning('The field name cannot be empty.')
      return
    }
    setBusy(true)
    try {
      await plotsApi.update(id, { name: edit.name.trim(), notes: edit.notes.trim() || null })
      setEditing(false)
      load()
    } catch (requestError) {
      toast.error(readableError(requestError))
    } finally {
      setBusy(false)
    }
  }

  const removeField = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setBusy(true)
    try {
      await plotsApi.remove(id)
      toast.success('Field deleted. Its scans are still in your history.')
      navigate('/fields')
    } catch (requestError) {
      toast.error(readableError(requestError))
      setBusy(false)
    }
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="card">
          <EmptyState title="Field not found" description="It may have been deleted."
            action={<Link to="/fields" className="btn-primary">Back to my fields</Link>} />
        </div>
      </div>
    )
  }
  if (error) return <div className="mx-auto max-w-3xl px-4 py-12"><ErrorBlock message={error} onRetry={load} /></div>
  if (!field) return <LoadingBlock className="py-24" label="Loading field..." />

  const trend = field.trend
  const scans = [...trend.points].reverse()

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Link to="/fields" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> My fields
      </Link>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        {editing ? (
          <form onSubmit={saveEdit} className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
            <div>
              <label htmlFor="edit-name" className="label">Name</label>
              <input id="edit-name" className="input" maxLength={60} value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </div>
            <div>
              <label htmlFor="edit-notes" className="label">Notes</label>
              <input id="edit-notes" className="input" maxLength={500} value={edit.notes}
                onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
            </div>
            <button type="submit" className="btn-primary" disabled={busy}>Save</button>
            <button type="button" className="btn-secondary" onClick={() => setEditing(false)}>Cancel</button>
          </form>
        ) : (
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 sm:text-3xl">{field.name}</h1>
            <p className="mt-1 text-sm text-slate-600">
              {field.crop || 'Any crop'} · {field.scan_count} scan{field.scan_count === 1 ? '' : 's'}
              {field.notes ? ` · ${field.notes}` : ''}
            </p>
          </div>
        )}
        {!editing && (
          <div className="flex flex-wrap gap-2">
            <Link to={`/detect?field=${field.id}`} className="btn-primary">
              <ScanLine className="h-4 w-4" /> Scan this field
            </Link>
            <button type="button" className="btn-secondary"
              onClick={() => { setEdit({ name: field.name, notes: field.notes || '' }); setEditing(true) }}>
              <Pencil className="h-4 w-4" /> Edit
            </button>
            <button type="button" className={confirmDelete ? 'btn-primary bg-red-600 hover:bg-red-700' : 'btn-secondary'}
              onClick={removeField} onBlur={() => setConfirmDelete(false)} disabled={busy}>
              <Trash2 className="h-4 w-4" /> {confirmDelete ? 'Click again to delete' : 'Delete'}
            </button>
          </div>
        )}
      </div>

      {field.crop_mismatch && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {field.crop_mismatch}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* Verdict + chart */}
        <section className="card-padded space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`badge ${TREND_STYLES[trend.status] || TREND_STYLES.no_data}`}>{trend.headline}</span>
            {trend.change_pp != null && (
              <span className="text-xs font-semibold tabular-nums text-slate-500">
                {trend.change_pp > 0 ? '+' : ''}{trend.change_pp} percentage points
              </span>
            )}
          </div>
          <p className="text-sm text-slate-700">{trend.detail}</p>

          {chart.points.length >= 1 && (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart.points} margin={{ top: 22, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="t" type="number" scale="time" domain={['dataMin - 86400000', 'dataMax + 86400000']}
                    tickFormatter={(t) => formatDate(new Date(t).toISOString(), { year: undefined })} fontSize={11} />
                  <YAxis unit="%" fontSize={11} domain={[0, (max) => Math.max(10, Math.ceil(max / 5) * 5)]} />
                  <Tooltip labelFormatter={(t) => formatDateTime(new Date(t).toISOString())}
                    formatter={(v) => [`${Number(v).toFixed(1)}%`, 'Damaged leaf area']} />
                  {chart.sprays.map((s, index) => (
                    <ReferenceLine key={`${s.t}-${index}`} x={s.t} stroke="#0284c7" strokeDasharray="4 3"
                      label={{ value: 'Spray', position: 'top', fill: '#0284c7', fontSize: 10 }} ifOverflow="extendDomain" />
                  ))}
                  <Line type="monotone" dataKey="pct" stroke="#16a34a" strokeWidth={2.5} dot={{ r: 4 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {trend.advice?.length > 0 && (
            <ul className="space-y-1.5">
              {trend.advice.map((a) => (
                <li key={a} className="rounded-xl bg-slate-50 p-2.5 text-sm text-slate-700">{a}</li>
              ))}
            </ul>
          )}

          {trend.alternatives?.length > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3">
              <p className="text-sm font-semibold text-red-900">Try a different active ingredient next:</p>
              <ul className="mt-1.5 space-y-1 text-sm text-red-950">
                {trend.alternatives.map((alt) => (
                  <li key={alt.name}>
                    <strong>{alt.name}</strong> ({alt.active_ingredient}) - {alt.dose}
                    {alt.phi_days != null ? `, wait ${alt.phi_days} days before harvest` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {trend.next_rescan_date && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <p className="flex items-center gap-1.5 text-sm font-medium text-amber-800">
                <CalendarClock className="h-4 w-4" aria-hidden="true" /> Next rescan: {formatDate(trend.next_rescan_date)}
              </p>
              <button
                type="button"
                className="btn-ghost px-2 py-1 text-xs font-semibold text-leaf-700"
                onClick={() =>
                  downloadCalendar(`cropdoc-rescan-${trend.next_rescan_date}.ics`, [
                    {
                      date: trend.next_rescan_date,
                      title: `Rescan ${field.name} in CropDoc`,
                      description:
                        'Photograph the same plants and choose this field on the Detect page to see whether the ' +
                        'treatment is working.',
                    },
                  ])
                }
              >
                <CalendarPlus className="h-4 w-4" aria-hidden="true" /> Remind me
              </button>
            </div>
          )}
        </section>

        {/* Spray log */}
        <section className="card-padded h-fit space-y-4">
          <h2 className="section-title"><SprayCan className="h-4 w-4 text-leaf-600" aria-hidden="true" /> Spray log</h2>
          <form onSubmit={addSpray} className="space-y-2.5">
            <div>
              <label htmlFor="spray-date" className="label">Date sprayed</label>
              <input id="spray-date" type="date" className="input" max={todayLocal()} value={spray.date}
                onChange={(e) => setSpray({ ...spray, date: e.target.value })} required />
            </div>
            <div>
              <label htmlFor="spray-product" className="label">Product</label>
              <input id="spray-product" className="input" list="spray-products" maxLength={120}
                placeholder="e.g. Mancozeb 75 % WP" value={spray.product}
                onChange={(e) => setSpray({ ...spray, product: e.target.value })} />
              <datalist id="spray-products">
                {products.map((name) => <option key={name} value={name} />)}
              </datalist>
            </div>
            <div>
              <label htmlFor="spray-notes" className="label">Notes <span className="font-normal text-slate-400">(optional)</span></label>
              <input id="spray-notes" className="input" maxLength={300} placeholder="e.g. rained next day"
                value={spray.notes} onChange={(e) => setSpray({ ...spray, notes: e.target.value })} />
            </div>
            <button type="submit" className="btn-primary w-full" disabled={savingSpray}>
              {savingSpray ? <Spinner className="h-4 w-4" /> : <Plus className="h-4 w-4" />} Log spray
            </button>
          </form>

          {field.treatments?.length > 0 ? (
            <ul className="space-y-1.5">
              {[...field.treatments].sort((a, b) => b.date.localeCompare(a.date)).map((t) => (
                <li key={t.id} className="flex items-start justify-between gap-2 rounded-xl bg-sky-50 p-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block font-semibold text-sky-950">{t.product}</span>
                    <span className="text-xs text-sky-800">{formatDate(t.date)}{t.notes ? ` · ${t.notes}` : ''}</span>
                  </span>
                  <button type="button" onClick={() => removeSpray(t.id)} className="btn-ghost p-1 text-slate-500"
                    aria-label={`Remove ${t.product} on ${t.date}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">No sprays logged yet.</p>
          )}
        </section>
      </div>

      {/* Scans */}
      <section className="card-padded">
        <h2 className="section-title">Scans in this field</h2>
        {scans.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            No scans yet. Use <strong>Scan this field</strong>, or open a scan from History and file it here.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {scans.map((scan) => (
              <li key={scan.id}>
                <Link to={`/history/${scan.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-slate-50">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-800">{scan.label}</span>
                    <span className="text-xs text-slate-500">{formatDateTime(scan.created_at)}</span>
                    {scan.excluded_reason && (
                      <span className="block text-xs text-amber-700">Not used in the trend: {scan.excluded_reason}</span>
                    )}
                  </span>
                  {scan.severity_level && <SeverityBadge level={scan.severity_level} percentage={scan.severity_percentage} />}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
