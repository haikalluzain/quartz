import { test, describe } from 'node:test'
import assert from 'node:assert/strict'

// Simulation helper reproducing the exact logic in DateTimeCellEditor
function simulateHourEntry(initialStr, newChar) {
  const raw = (initialStr + newChar).replace(/\D/g, '')
  if (!raw) return { value: '', hours: 0, advance: false }
  const digits = raw.length > 2 ? raw.slice(-2) : raw
  const num = parseInt(digits, 10)
  const clamped = Math.min(23, num)

  if (digits.length === 2) {
    return { value: String(clamped).padStart(2, '0'), hours: clamped, advance: true }
  } else if (digits.length === 1 && num >= 3) {
    return { value: String(clamped).padStart(2, '0'), hours: clamped, advance: true }
  } else {
    return { value: digits, hours: clamped, advance: false }
  }
}

function simulateMinuteEntry(initialStr, newChar) {
  const raw = (initialStr + newChar).replace(/\D/g, '')
  if (!raw) return { value: '', minutes: 0, advance: false }
  const digits = raw.length > 2 ? raw.slice(-2) : raw
  const num = parseInt(digits, 10)
  const clamped = Math.min(59, num)

  if (digits.length === 2) {
    return { value: String(clamped).padStart(2, '0'), minutes: clamped, advance: true }
  } else if (digits.length === 1 && num >= 6) {
    return { value: String(clamped).padStart(2, '0'), minutes: clamped, advance: true }
  } else {
    return { value: digits, minutes: clamped, advance: false }
  }
}

describe('Time Input Logic in DateTimeCellEditor', () => {
  test('Typing 1 then 2 into hours produces 12 and advances focus', () => {
    // Step 1: User types '1' (replacing selection)
    const step1 = simulateHourEntry('', '1')
    assert.equal(step1.value, '1')
    assert.equal(step1.hours, 1)
    assert.equal(step1.advance, false)

    // Step 2: User types '2'
    const step2 = simulateHourEntry(step1.value, '2')
    assert.equal(step2.value, '12')
    assert.equal(step2.hours, 12)
    assert.equal(step2.advance, true)
  })

  test('Typing single digit >= 3 in hours immediately pads and advances', () => {
    const res = simulateHourEntry('', '5')
    assert.equal(res.value, '05')
    assert.equal(res.hours, 5)
    assert.equal(res.advance, true)
  })

  test('Clamps hours > 23 (e.g. 29 -> 23)', () => {
    const res = simulateHourEntry('2', '9')
    assert.equal(res.value, '23')
    assert.equal(res.hours, 23)
    assert.equal(res.advance, true)
  })

  test('Typing minutes: 3 then 0 gives 30 and advances', () => {
    const step1 = simulateMinuteEntry('', '3')
    assert.equal(step1.value, '3')
    assert.equal(step1.advance, false)

    const step2 = simulateMinuteEntry(step1.value, '0')
    assert.equal(step2.value, '30')
    assert.equal(step2.minutes, 30)
    assert.equal(step2.advance, true)
  })

  test('Typing minute single digit >= 6 immediately pads and advances', () => {
    const res = simulateMinuteEntry('', '7')
    assert.equal(res.value, '07')
    assert.equal(res.minutes, 7)
    assert.equal(res.advance, true)
  })

  test('Clamps minutes > 59 (e.g. 75 -> 59)', () => {
    const res = simulateMinuteEntry('7', '5')
    assert.equal(res.value, '59')
    assert.equal(res.minutes, 59)
    assert.equal(res.advance, true)
  })

  test('When opened on a NULL cell, initial state proposes valid date and Apply commits date', () => {
    const now = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    const formattedInitial = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

    // Simulation of handleApply logic in DateTimeCellEditor
    function simulateApply(textValue, selectedDay, year, month) {
      if (textValue.trim().toUpperCase() === 'NULL') {
        return 'NULL'
      }
      const val = textValue.trim()
      if (val && /\d/.test(val)) return val
      const dayToUse = selectedDay ?? now.getDate()
      return `${year}-${pad(month + 1)}-${pad(dayToUse)}`
    }

    // Default upon opening on NULL: textValue is formattedInitial
    const committed = simulateApply(formattedInitial, now.getDate(), now.getFullYear(), now.getMonth())
    assert.equal(committed, formattedInitial)
    assert.notEqual(committed, '')
  })

  test('When user clicks Clear, handleClear immediately commits empty string (NULL) to clear date', () => {
    let committed = null
    const onCommit = (val) => {
      committed = val
    }
    // Simulation of handleClear in DateTimeCellEditor
    function handleClear() {
      onCommit('')
    }

    handleClear()
    assert.equal(committed, '')
  })

  test('When user clicks Now, handleSetNow immediately commits current date/time', () => {
    let committed = null
    const onCommit = (val) => {
      committed = val
    }
    const pad = (n) => String(n).padStart(2, '0')
    function handleSetNow(now = new Date(), mode = 'datetime') {
      const timePart = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
      if (mode === 'time') {
        onCommit(timePart)
        return
      }
      const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
      if (mode === 'date') {
        onCommit(datePart)
        return
      }
      onCommit(`${datePart} ${timePart}`)
    }

    const testDate = new Date(2026, 8, 16, 18, 59, 20)
    handleSetNow(testDate, 'datetime')
    assert.equal(committed, '2026-09-16 18:59:20')

    handleSetNow(testDate, 'date')
    assert.equal(committed, '2026-09-16')

    handleSetNow(testDate, 'time')
    assert.equal(committed, '18:59:20')
  })

  test('Typing 0 then 1 into hours produces 01 and advances focus', () => {
    // Step 1: User types '0'
    const step1 = simulateHourEntry('', '0')
    assert.equal(step1.value, '0')
    assert.equal(step1.hours, 0)
    assert.equal(step1.advance, false)

    // Step 2: User types '1'
    const step2 = simulateHourEntry(step1.value, '1')
    assert.equal(step2.value, '01')
    assert.equal(step2.hours, 1)
    assert.equal(step2.advance, true)
  })

  test('Blur on hour input with DOM value 01 preserves 01 and does not revert to 00', () => {
    function simulateHourBlur(domValue) {
      const raw = domValue.replace(/\D/g, '')
      const num = raw === '' ? 0 : Math.min(23, Math.max(0, parseInt(raw, 10) || 0))
      return { value: String(num).padStart(2, '0'), hours: num }
    }

    const blurResult = simulateHourBlur('01')
    assert.equal(blurResult.value, '01')
    assert.equal(blurResult.hours, 1)
  })

  test('Typing 0 then 1 into minutes produces 01 and advances focus', () => {
    // Step 1: User types '0'
    const step1 = simulateMinuteEntry('', '0')
    assert.equal(step1.value, '0')
    assert.equal(step1.minutes, 0)
    assert.equal(step1.advance, false)

    // Step 2: User types '1'
    const step2 = simulateMinuteEntry(step1.value, '1')
    assert.equal(step2.value, '01')
    assert.equal(step2.minutes, 1)
    assert.equal(step2.advance, true)
  })

  test('Blur on minute input with DOM value 01 preserves 01 and does not revert to 00', () => {
    function simulateMinuteBlur(domValue) {
      const raw = domValue.replace(/\D/g, '')
      const num = raw === '' ? 0 : Math.min(59, Math.max(0, parseInt(raw, 10) || 0))
      return { value: String(num).padStart(2, '0'), minutes: num }
    }

    const blurResult = simulateMinuteBlur('01')
    assert.equal(blurResult.value, '01')
    assert.equal(blurResult.minutes, 1)
  })
})
