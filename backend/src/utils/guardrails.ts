export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export function checkDiet(veg_type: string, jain_friendly: boolean, diet: Diet): { ok: boolean; reason?: string } {
  if (diet === 'veg' && veg_type !== 'veg')
    return { ok: false, reason: `Dish is ${veg_type} — your diet is vegetarian.` };
  if (diet === 'jain' && !jain_friendly)
    return { ok: false, reason: 'Dish is not Jain-friendly — your diet is Jain.' };
  if (diet === 'eggetarian' && veg_type === 'nonveg')
    return { ok: false, reason: 'Dish is non-veg — your diet is eggetarian.' };
  return { ok: true };
}

export function checkAllergens(dishAllergens: string[], userAllergens: string[]): { conflict: boolean; offending: string[] } {
  const offending = dishAllergens.filter(a => userAllergens.includes(a));
  return { conflict: offending.length > 0, offending };
}
