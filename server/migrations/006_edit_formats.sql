-- Edits now come in several styles. Remember which one each video used, so the next one differs.

ALTER TABLE show_history ADD COLUMN format text;
UPDATE show_history h SET format = 'phonk' FROM shows s WHERE s.id = h.show_id AND s.type = 'chess';
UPDATE runs r SET content = r.content || '{"format": "phonk"}' FROM shows s WHERE s.id = r.show_id AND s.type = 'chess' AND r.content ? 'title';
