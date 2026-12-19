import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api from '../utils/api';

const GOAL_OPTIONS = [
  { value: 'placements', label: 'Placements / Internships' },
  { value: 'startup', label: 'Startup / Entrepreneurship' },
  { value: 'higher_studies', label: 'Higher Studies (GATE / CAT / GRE)' },
  { value: 'research', label: 'Research / Publications' },
  { value: 'competitive_programming', label: 'Competitive Programming / Hackathons' },
  { value: 'sports', label: 'Sports & Athletics' },
  { value: 'creative', label: 'Creative / Arts / Clubs' },
  { value: 'balanced', label: 'Balanced College Life' },
];

const INTEREST_TAGS = ['coding', 'cricket', 'football', 'badminton', 'music', 'reading', 'gaming', 'gym', 'photography', 'chess', 'movies', 'robotics'];
const LANGUAGE_TAGS = ['English', 'Hindi', 'Marathi', 'Gujarati', 'Tamil', 'Telugu', 'Kannada', 'Bengali'];

const STEPS = ['Sleep & Cleanliness', 'Goals & Study', 'Social & Lifestyle', 'Dealbreakers & Consent'];

function ImportanceSelect({ label, value, onChange }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, fontSize: 12, color: 'var(--text-muted)' }}>
      <span>{label}:</span>
      {[
        { v: 1, t: "Don't care" },
        { v: 2, t: 'Prefer' },
        { v: 3, t: 'Very important' },
      ].map(opt => (
        <button
          key={opt.v}
          type="button"
          className={`btn btn-sm ${Number(value || 2) === opt.v ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '2px 8px', fontSize: 11 }}
          onClick={() => onChange(opt.v)}
        >
          {opt.t}
        </button>
      ))}
    </div>
  );
}

export default function RoommatePreferences() {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({ bedtime: '23:30', wakeTime: '07:30', cleanliness: 3, primaryGoal: 'balanced', studyLocation: 'room', silenceNeeded: 3, studyAudio: 'headphones', noiseTolerance: 3, extroversion: 3, guestFrequency: 2, acPreference: 3, sharingBelongings: 3, interests: [], languages: [] });
  const [importance, setImportance] = useState({ sleep: 2, cleanliness: 2, goal: 2, study: 2, noiseLight: 2, social: 2, interests: 2, lifestyle: 2, branchYear: 2 });
  const [consent, setConsent] = useState(false);
  const [completeness, setCompleteness] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/roommate/preferences')
      .then(({ data }) => {
        if (data.answers && Object.keys(data.answers).length) setAnswers(prev => ({ ...prev, ...data.answers }));
        if (data.importance && Object.keys(data.importance).length) setImportance(prev => ({ ...prev, ...data.importance }));
        setConsent(Boolean(data.consent_given));
        setCompleteness(data.completeness || 0);
      })
      .catch(e => toast.error(e.response?.data?.error || 'Failed to load preferences'))
      .finally(() => setLoading(false));
  }, []);

  const toggleTag = (field, tag) => {
    const arr = Array.isArray(answers[field]) ? answers[field] : [];
    const next = arr.includes(tag) ? arr.filter(x => x !== tag) : [...arr, tag];
    setAnswers({ ...answers, [field]: next });
  };

  const savePreferences = async (giveConsent) => {
    if (giveConsent && !consent) {
      toast.error('Please check the consent box before submitting');
      return;
    }
    setSaving(true);
    try {
      const { data } = await api.put('/roommate/preferences', {
        answers,
        importance,
        consent_given: giveConsent ? true : consent,
      });
      setCompleteness(data.completeness);
      toast.success(giveConsent ? 'Preferences submitted for roommate matching!' : 'Draft saved');
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to save preferences');
    } finally {
      setSaving(false);
    }
  };

  const handleWithdraw = async () => {
    if (!window.confirm('Delete your questionnaire answers and withdraw matching consent?')) return;
    setSaving(true);
    try {
      const { data } = await api.delete('/roommate/preferences');
      toast.success(data.message);
      setConsent(false);
      setCompleteness(0);
    } catch (e) {
      toast.error(e.response?.data?.error || 'Failed to delete preferences');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="loading"><div className="spinner"></div></div>;

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <div className="page-title">Roommate Preferences</div>
          <div className="page-subtitle">Completeness: {Math.round(completeness * 100)}% • Step {step + 1} of {STEPS.length}: {STEPS[step]}</div>
        </div>
        <button className="btn btn-outline btn-sm" style={{ color: '#ef4444' }} onClick={handleWithdraw} disabled={saving}>
          Delete My Data
        </button>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            className={`btn btn-sm ${step === idx ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setStep(idx)}
          >
            {idx + 1}. {label}
          </button>
        ))}
      </div>

      <div className="card">
        {step === 0 && (
          <div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Typical Bedtime (24h HH:MM)</label>
                <input type="time" className="form-input" value={answers.bedtime || '23:30'} onChange={e => setAnswers({ ...answers, bedtime: e.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label">Typical Wake Time (24h HH:MM)</label>
                <input type="time" className="form-input" value={answers.wakeTime || '07:30'} onChange={e => setAnswers({ ...answers, wakeTime: e.target.value })} />
              </div>
            </div>
            <ImportanceSelect label="Sleep schedule importance" value={importance.sleep} onChange={v => setImportance({ ...importance, sleep: v })} />

            <div className="form-group" style={{ marginTop: 18 }}>
              <label className="form-label">Cleanliness / Tidiness (1 = Relaxed, 5 = Spotless): {answers.cleanliness}</label>
              <input type="range" min="1" max="5" value={answers.cleanliness || 3} onChange={e => setAnswers({ ...answers, cleanliness: +e.target.value })} style={{ width: '100%' }} />
              <ImportanceSelect label="Cleanliness importance" value={importance.cleanliness} onChange={v => setImportance({ ...importance, cleanliness: v })} />
            </div>
          </div>
        )}

        {step === 1 && (
          <div>
            <div className="form-group">
              <label className="form-label">Primary Semester Goal</label>
              <select className="form-select" value={answers.primaryGoal || 'balanced'} onChange={e => setAnswers({ ...answers, primaryGoal: e.target.value })}>
                {GOAL_OPTIONS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
              </select>
              <ImportanceSelect label="Goal alignment importance" value={importance.goal} onChange={v => setImportance({ ...importance, goal: v })} />
            </div>

            <div className="form-row" style={{ marginTop: 16 }}>
              <div className="form-group">
                <label className="form-label">Preferred Study Location</label>
                <select className="form-select" value={answers.studyLocation || 'room'} onChange={e => setAnswers({ ...answers, studyLocation: e.target.value })}>
                  <option value="room">In-room</option>
                  <option value="library">Library / Study Hall</option>
                  <option value="both">Both</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Study Audio Preference</label>
                <select className="form-select" value={answers.studyAudio || 'headphones'} onChange={e => setAnswers({ ...answers, studyAudio: e.target.value })}>
                  <option value="silence">Complete Silence</option>
                  <option value="headphones">Headphones</option>
                  <option value="speakers">Light Music / Speakers</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Silence Needed While Studying (1–5): {answers.silenceNeeded || 3}</label>
              <input type="range" min="1" max="5" value={answers.silenceNeeded || 3} onChange={e => setAnswers({ ...answers, silenceNeeded: +e.target.value })} style={{ width: '100%' }} />
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13 }}>
                <input type="checkbox" checked={Boolean(answers.lateNightStudy)} onChange={e => setAnswers({ ...answers, lateNightStudy: e.target.checked })} />
                I frequently study late at night (after midnight)
              </label>
              <ImportanceSelect label="Study style importance" value={importance.study} onChange={v => setImportance({ ...importance, study: v })} />
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Noise Tolerance (1–5): {answers.noiseTolerance || 3}</label>
                <input type="range" min="1" max="5" value={answers.noiseTolerance || 3} onChange={e => setAnswers({ ...answers, noiseTolerance: +e.target.value })} style={{ width: '100%' }} />
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 13 }}>
                  <input type="checkbox" checked={Boolean(answers.lightSleeper)} onChange={e => setAnswers({ ...answers, lightSleeper: e.target.checked })} />
                  I am a light sleeper (sensitive to light/sound)
                </label>
                <ImportanceSelect label="Noise/Light importance" value={importance.noiseLight} onChange={v => setImportance({ ...importance, noiseLight: v })} />
              </div>

              <div className="form-group">
                <label className="form-label">Social Style (1 = Introvert, 5 = Extrovert): {answers.extroversion || 3}</label>
                <input type="range" min="1" max="5" value={answers.extroversion || 3} onChange={e => setAnswers({ ...answers, extroversion: +e.target.value })} style={{ width: '100%' }} />
                <label className="form-label" style={{ marginTop: 8 }}>Visitor / Guest Frequency (1–5): {answers.guestFrequency || 2}</label>
                <input type="range" min="1" max="5" value={answers.guestFrequency || 2} onChange={e => setAnswers({ ...answers, guestFrequency: +e.target.value })} style={{ width: '100%' }} />
                <ImportanceSelect label="Social style importance" value={importance.social} onChange={v => setImportance({ ...importance, social: v })} />
              </div>
            </div>

            <div className="form-row" style={{ marginTop: 12 }}>
              <div className="form-group">
                <label className="form-label">AC / Cool Temperature Preference (1–5): {answers.acPreference || 3}</label>
                <input type="range" min="1" max="5" value={answers.acPreference || 3} onChange={e => setAnswers({ ...answers, acPreference: +e.target.value })} style={{ width: '100%' }} />
              </div>
              <div className="form-group">
                <label className="form-label">Comfort Sharing Belongings (1–5): {answers.sharingBelongings || 3}</label>
                <input type="range" min="1" max="5" value={answers.sharingBelongings || 3} onChange={e => setAnswers({ ...answers, sharingBelongings: +e.target.value })} style={{ width: '100%' }} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={Boolean(answers.earlyGym)} onChange={e => setAnswers({ ...answers, earlyGym: e.target.checked })} />
                Early morning gym / workout routine
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={Boolean(answers.gaming)} onChange={e => setAnswers({ ...answers, gaming: e.target.checked })} />
                Regular multiplayer gaming
              </label>
            </div>
            <ImportanceSelect label="Lifestyle importance" value={importance.lifestyle} onChange={v => setImportance({ ...importance, lifestyle: v })} />

            <div className="form-group" style={{ marginTop: 16 }}>
              <label className="form-label">Interests & Hobbies</label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {INTEREST_TAGS.map(t => (
                  <button key={t} type="button" className={`btn btn-sm ${(answers.interests || []).includes(t) ? 'btn-primary' : 'btn-outline'}`} onClick={() => toggleTag('interests', t)}>
                    {t}
                  </button>
                ))}
              </div>
              <ImportanceSelect label="Interests importance" value={importance.interests} onChange={v => setImportance({ ...importance, interests: v })} />
            </div>

            <div className="form-group" style={{ marginTop: 12 }}>
              <label className="form-label">Comfortable Languages</label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {LANGUAGE_TAGS.map(l => (
                  <button key={l} type="button" className={`btn btn-sm ${(answers.languages || []).includes(l) ? 'btn-primary' : 'btn-outline'}`} onClick={() => toggleTag('languages', l)}>
                    {l}
                  </button>
                ))}
              </div>
              <ImportanceSelect label="Same branch/year importance" value={importance.branchYear} onChange={v => setImportance({ ...importance, branchYear: v })} />
            </div>
          </div>
        )}

        {step === 3 && (
          <div>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
              Declare both your own habits and strict dealbreakers (hard constraints never violated by matching):
            </p>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Habit</th><th>I do this</th><th>I cannot tolerate this in my room</th></tr></thead>
                <tbody>
                  {[
                    { label: 'Smoking / Vaping', does: 'doesSmoking', forbids: 'forbidsSmoking' },
                    { label: 'Alcohol in room', does: 'doesAlcohol', forbids: 'forbidsAlcohol' },
                    { label: 'Non-veg food in room', does: 'doesNonVeg', forbids: 'forbidsNonVeg' },
                    { label: 'Pets / Allergens', does: 'hasPets', forbids: 'forbidsPets' },
                    { label: 'Lights on late at night', does: 'needsLightsOn', forbids: 'forbidsLightsOn' },
                  ].map(row => (
                    <tr key={row.does}>
                      <td>{row.label}</td>
                      <td><input type="checkbox" checked={Boolean(answers[row.does])} onChange={e => setAnswers({ ...answers, [row.does]: e.target.checked })} /></td>
                      <td><input type="checkbox" checked={Boolean(answers[row.forbids])} onChange={e => setAnswers({ ...answers, [row.forbids]: e.target.checked })} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="form-group" style={{ marginTop: 16 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500 }}>
                <input type="checkbox" checked={Boolean(answers.accessibilityNeeds)} onChange={e => setAnswers({ ...answers, accessibilityNeeds: e.target.checked })} />
                I have an accessibility / medical room need (visible to warden/admin only, e.g., ground floor)
              </label>
              {answers.accessibilityNeeds && (
                <input className="form-input" style={{ marginTop: 8 }} placeholder="Optional note for warden (e.g., ground floor or low bunk)" value={answers.accessibilityNote || ''} onChange={e => setAnswers({ ...answers, accessibilityNote: e.target.value })} />
              )}
            </div>

            <div style={{ marginTop: 16, padding: 12, borderRadius: 8, background: 'var(--accent-light)', fontSize: 13 }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} style={{ marginTop: 3 }} />
                <span>
                  <strong>Consent (DPDP Act 2023):</strong> I consent to VJTI FAM processing these preferences solely for hostel room allocation. Raw answers are never shared with other students, and I may withdraw consent and delete my preferences at any time.
                </span>
              </label>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20, gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-outline" disabled={step === 0} onClick={() => setStep(s => s - 1)}>Previous</button>
            {step < STEPS.length - 1 && (
              <button type="button" className="btn btn-primary" onClick={() => setStep(s => s + 1)}>Next</button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-outline" onClick={() => savePreferences(false)} disabled={saving}>
              Save Draft
            </button>
            {step === STEPS.length - 1 && (
              <button type="button" className="btn btn-primary" onClick={() => savePreferences(true)} disabled={saving || !consent}>
                {saving ? 'Saving...' : 'Submit & Enable Matching'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
