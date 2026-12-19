import { formatMoney, amountToPersianWords, toPersianDigits } from '../../shared/utils/money.js'

export function useMoneyFormat() {
  const config = useRuntimeConfig()
  const displayCurrency = useState('displayCurrency', () => config.public.defaultDisplayCurrency || 'TOMAN')

  function toggleCurrency() {
    displayCurrency.value = displayCurrency.value === 'TOMAN' ? 'RIAL' : 'TOMAN'
  }

  function setCurrency(currency) {
    if (currency === 'TOMAN' || currency === 'RIAL') {
      displayCurrency.value = currency
    }
  }

  function format(rialValue, options = {}) {
    return formatMoney(rialValue, {
      currency: options.currency || displayCurrency.value,
      withUnit: options.withUnit ?? true,
      persianDigits: options.persianDigits ?? true
    })
  }

  function toWords(rialValue, currency = 'RIAL') {
    return amountToPersianWords(rialValue, currency)
  }

  return {
    displayCurrency,
    toggleCurrency,
    setCurrency,
    format,
    toWords,
    toPersianDigits
  }
}
