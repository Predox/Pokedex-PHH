import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  clearAbsoluteSave,
  consumeInventoryItem,
  exportAbsoluteSaveJson,
  getBoxInstances,
  importAbsoluteSaveJson,
  loadAbsoluteSave,
  replacePokemonInstance,
} from '../../services/absoluteSave'
import {
  applyXpToPokemonInstance,
  restorePokemonInstanceHp,
} from '../../services/campaignPokemon'
import { getItemCatalogEntry } from '../../services/pokeApi'
import { getXpToNextLevel } from '../../services/battleProgress'
import { BALL_ITEM_IDS, BERRY_ITEM_IDS, type InventoryItemId, type ItemCatalogEntry } from '../../types/game'

function slugToTitle(value: string): string {
  return value
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function InventoryPage() {
  const navigate = useNavigate()
  const [saveData, setSaveData] = useState(() => loadAbsoluteSave())
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null)
  const [savePayload, setSavePayload] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [itemCatalogById, setItemCatalogById] = useState<Record<string, ItemCatalogEntry>>({})

  const boxInstances = useMemo(() => getBoxInstances(saveData), [saveData])
  const visibleInventoryIds = useMemo(() => {
    const ids = new Set<InventoryItemId>()
    BALL_ITEM_IDS.forEach((itemId) => {
      if ((saveData.inventory[itemId] ?? 0) > 0) {
        ids.add(itemId)
      }
    })
    BERRY_ITEM_IDS.forEach((itemId) => {
      if ((saveData.inventory[itemId] ?? 0) > 0) {
        ids.add(itemId)
      }
    })
    ;(['potion', 'super-potion', 'revive', 'rare-candy'] as const).forEach((itemId) => {
      if ((saveData.inventory[itemId] ?? 0) > 0) {
        ids.add(itemId)
      }
    })
    return Array.from(ids)
  }, [saveData.inventory])

  useEffect(() => {
    if (boxInstances.length === 0) {
      setSelectedInstanceId(null)
      return
    }
    if (selectedInstanceId && boxInstances.some((instance) => instance.instanceId === selectedInstanceId)) {
      return
    }
    setSelectedInstanceId(boxInstances[0]?.instanceId ?? null)
  }, [boxInstances, selectedInstanceId])

  useEffect(() => {
    const missingIds = visibleInventoryIds.filter((itemId) => !itemCatalogById[itemId])
    if (missingIds.length === 0) {
      return
    }

    void Promise.all(missingIds.map((itemId) => getItemCatalogEntry(itemId)))
      .then((entries) => {
        setItemCatalogById((current) => {
          const next = { ...current }
          entries.forEach((entry) => {
            next[entry.id] = entry
          })
          return next
        })
      })
      .catch(() => {
        // O fallback local continua suficiente se algum item falhar.
      })
  }, [itemCatalogById, visibleInventoryIds])

  const handleUseRareCandy = async () => {
    if (!selectedInstanceId) {
      setMessage('Selecione um Pokemon do box para usar Rare Candy.')
      return
    }

    const target = saveData.pokemonBox[selectedInstanceId]
    if (!target) {
      setMessage('Pokemon selecionado nao encontrado.')
      return
    }
    if (target.level >= 50) {
      setMessage('Esse Pokemon ja esta no nivel maximo.')
      return
    }

    const consumed = consumeInventoryItem('rare-candy', 1)
    if (!consumed.ok) {
      setSaveData(consumed.save)
      setMessage('Voce nao possui Rare Candy.')
      return
    }

    const requiredXp = Math.max(1, getXpToNextLevel(target.level) - target.xp)
    const leveled = await applyXpToPokemonInstance(target, requiredXp)
    const restored = await restorePokemonInstanceHp(leveled.instance)
    replacePokemonInstance(restored)
    setSaveData(loadAbsoluteSave())
    setMessage(`${restored.displayName} recebeu uma Rare Candy.`)
  }

  const handleExportSave = async () => {
    const payload = exportAbsoluteSaveJson()
    setSavePayload(payload)
    try {
      await navigator.clipboard.writeText(payload)
      setMessage('Save absoluto copiado para a area de transferencia.')
    } catch {
      setMessage('Save gerado no campo abaixo.')
    }
  }

  const handleImportSave = () => {
    try {
      const imported = importAbsoluteSaveJson(savePayload)
      setSaveData(imported)
      setMessage('Save importado com sucesso.')
    } catch {
      setMessage('Falha ao importar. Verifique se o JSON esta valido.')
    }
  }

  const handleResetSave = () => {
    clearAbsoluteSave()
    setSaveData(loadAbsoluteSave())
    setSavePayload('')
    setMessage('Save absoluto resetado para a versao 2.')
  }

  return (
    <main className="app-shell pokedex-shell inventory-shell">
      <section className="pokedex-console battle-console">
        <div className="pokedex-console-top battle-console-top" aria-hidden="true">
          <span className="pokedex-lens pokedex-lens-main" />
          <span className="pokedex-lens pokedex-lens-alert" />
          <span className="pokedex-lens pokedex-lens-warn" />
          <span className="pokedex-lens pokedex-lens-ok" />
          <div className="pokedex-speaker-grill">
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>

        <div className="pokedex-console-body battle-console-body">
          <section className="hero-banner battle-header">
            <div className="hero-copy">
              <span className="hero-chip">Trainer Bag</span>
              <h1>Bolsa</h1>
              <p>
                Consulte bolas, berries, itens de suporte e ferramentas de save da campanha.
              </p>
            </div>
            <div className="campaign-header-actions">
              <button type="button" className="ghost-button" onClick={() => navigate('/')}>
                Pokedex
              </button>
              <button type="button" className="ghost-button" onClick={() => navigate('/campaign')}>
                Campanha
              </button>
            </div>
          </section>

          <section className="battle-setup campaign-setup">
            <h2>Itens da bolsa</h2>
            <div className="inventory-item-grid campaign-inventory-grid">
              {visibleInventoryIds.map((itemId) => (
                <article key={itemId} className="campaign-team-card campaign-item-card">
                  {itemCatalogById[itemId]?.spriteUrl ? (
                    <img
                      src={itemCatalogById[itemId]?.spriteUrl ?? ''}
                      alt={itemCatalogById[itemId]?.displayName ?? slugToTitle(itemId)}
                      loading="lazy"
                    />
                  ) : null}
                  <strong>{itemCatalogById[itemId]?.displayName ?? slugToTitle(itemId)}</strong>
                  <small>x{saveData.inventory[itemId] ?? 0}</small>
                  <small>{itemCatalogById[itemId]?.shortEffect ?? 'Sem descricao curta na API.'}</small>
                </article>
              ))}
            </div>
          </section>

          <section className="battle-setup campaign-setup">
            <h2>Usar Rare Candy</h2>
            <label className="search-box">
              <span>Pokemon do box</span>
              <select
                value={selectedInstanceId ?? ''}
                onChange={(event) => setSelectedInstanceId(event.target.value || null)}
              >
                {boxInstances.map((instance) => (
                  <option key={instance.instanceId} value={instance.instanceId}>
                    {instance.displayName} - Lv {instance.level}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="inline-button"
              onClick={() => void handleUseRareCandy()}
              disabled={(saveData.inventory['rare-candy'] ?? 0) <= 0 || boxInstances.length === 0}
            >
              Aplicar Rare Candy
            </button>
          </section>

          <section className="battle-setup campaign-setup">
            <h2>Save Absoluto</h2>
            <div className="battle-result-actions">
              <button type="button" className="inline-button" onClick={() => void handleExportSave()}>
                Exportar Save
              </button>
              <button type="button" className="inline-button" onClick={handleImportSave}>
                Importar Save
              </button>
              <button type="button" className="inline-button" onClick={handleResetSave}>
                Resetar Save
              </button>
            </div>
            <label className="search-box">
              <span>JSON do save</span>
              <textarea
                className="inventory-save-textarea"
                value={savePayload}
                onChange={(event) => setSavePayload(event.target.value)}
              />
            </label>
          </section>

          {message ? (
            <section className="battle-setup campaign-setup">
              <p>{message}</p>
            </section>
          ) : null}
        </div>
      </section>
    </main>
  )
}
