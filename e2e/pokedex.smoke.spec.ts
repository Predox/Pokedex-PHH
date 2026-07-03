import { expect, test } from '@playwright/test'

test('catalog renders and drawer opens with key sections', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'POKEDEX' })).toBeVisible()

  const firstCard = page.getByTestId('pokemon-card-1')
  await expect(firstCard).toBeVisible({ timeout: 60_000 })

  await page.getByPlaceholder('Buscar por nome ou numero').fill('pikachu')
  const pikachuCard = page.getByTestId('pokemon-card-25')
  await expect(pikachuCard).toBeVisible()
  await pikachuCard.click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(
    dialog.getByRole('heading', { name: /^Pikachu #0025$/ }),
  ).toBeVisible({
    timeout: 40_000,
  })
  await expect(dialog.getByText('Habitos Naturais')).toBeVisible()
  await expect(dialog.getByText('Movimentos que Pode Aprender')).toBeVisible()
  await expect(dialog.getByText('Locais de Encontro no Jogo')).toBeVisible()
})
