ALTER TABLE reviews ADD COLUMN grade TEXT CHECK (grade IS NULL OR length(grade) BETWEEN 1 AND 32);
