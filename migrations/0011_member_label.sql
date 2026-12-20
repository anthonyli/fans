-- Private creator note. Existing invitations supply the initial display value.
ALTER TABLE cards ADD COLUMN private_label TEXT
  CHECK(private_label IS NULL OR length(trim(private_label)) BETWEEN 1 AND 80);
