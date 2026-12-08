package httpapi

import "ez-finance/api/internal/finance"

// transactionResponse is the public shape for create, get, and monthly items.
type transactionResponse struct {
	ID          string `json:"id"`
	Description string `json:"description"`
	AmountCents int64  `json:"amountCents"`
	OccurredOn  string `json:"occurredOn"`
	CategoryID  string `json:"categoryId"`
	Kind        string `json:"kind"`
}

func transactionDTO(row finance.Transaction) transactionResponse {
	return transactionResponse{
		ID: row.ID, Description: row.Description, AmountCents: row.AmountCents,
		OccurredOn: row.OccurredOn, CategoryID: row.CategoryID, Kind: row.Kind,
	}
}
