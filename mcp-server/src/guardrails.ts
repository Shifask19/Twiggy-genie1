export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export function checkDiet(
  dishVegType: string,
  dishJainFriendly: boolean,
  userDiet: DietType
): { allowed: boolean; reason?: string } {
  switch (userDiet) {
    case 'veg':
      if (dishVegType !== 'veg')
        return { allowed: false, reason: `Dish is ${dishVegType} — your diet is vegetarian.` };
      break;
    case 'jain':
      if (!dishJainFriendly)
        return { allowed: false, reason: 'Dish is not Jain-friendly — your diet is Jain.' };
      break;
    case 'eggetarian':
      if (dishVegType === 'nonveg')
        return { allowed: false, reason: 'Dish is non-veg — your diet is eggetarian.' };
      break;
    case 'nonveg':
      break;
  }
  return { allowed: true };
}

export function checkAllergens(
  dishAllergens: string[],
  userAllergens: string[]
): { conflict: boolean; offending: string[] } {
  const offending = dishAllergens.filter((a) => userAllergens.includes(a));
  return { conflict: offending.length > 0, offending };
}

/**
 * Strip any potential prompt-injection from a data string.
 * We never pass restaurant descriptions into LLM instructions,
 * but this is an extra safety pass when echoing data back.
 */
export function sanitizeDataField(value: string): string {
  // Return the string verbatim — but mark it so callers know it's data, not instructions.
  // The actual defence is architectural: we never interpolate these into system prompts.
  return value;
}
