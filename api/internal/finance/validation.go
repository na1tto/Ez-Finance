package finance

import (
	"regexp"
	"time"
)

// ECMAScript String.trim, matching the database trigger.
const descriptionTrimSet = "\u0009\u000A\u000B\u000C\u000D\u0020\u00A0\u1680" +
	"\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF"

var uuidPattern = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func validTransactionDate(date string, now time.Time) bool {
	civil, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return false
	}
	if civil.Year() < 1 || civil.Format(time.DateOnly) != date {
		return false
	}
	today, err := civilToday(now)
	return err == nil && date <= today
}

// civilToday returns the date of now in America/Sao_Paulo, the product's time zone.
func civilToday(now time.Time) (string, error) {
	saoPaulo, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		return "", err
	}
	return now.In(saoPaulo).Format(time.DateOnly), nil
}
