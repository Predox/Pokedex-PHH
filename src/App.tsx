import { Navigate, Route, Routes } from 'react-router-dom'
import { SiteAudioProvider } from './audio/SiteAudioContext'
import { VolumeFloatingControl } from './audio/VolumeFloatingControl'
import { BattlePage } from './features/battle/BattlePage'
import { CampaignPage } from './features/campaign/CampaignPage'
import { InventoryPage } from './features/inventory/InventoryPage'
import { PokedexPage } from './features/pokedex/PokedexPage'
import { WorldMapPage } from './features/worldMap/WorldMapPage'

function App() {
  return (
    <SiteAudioProvider>
      <Routes>
        <Route path="/" element={<PokedexPage />} />
        <Route path="/battle" element={<BattlePage />} />
        <Route path="/campaign" element={<CampaignPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/world-map" element={<WorldMapPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <VolumeFloatingControl />
    </SiteAudioProvider>
  )
}

export default App
