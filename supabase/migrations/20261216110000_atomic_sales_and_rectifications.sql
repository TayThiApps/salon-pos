-- Salon POS: atomic sales and rectifications.
-- All document and line inserts happen in one PostgreSQL transaction.
-- Functions run as the authenticated caller and therefore respect RLS.

-- ---------------------------------------------------------------------
-- Atomic sale creation
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_sale_atomic(
  p_client_id bigint,
  p_description text,
  p_transaction_date timestamptz,
  p_doc_type text,
  p_payment_method text,
  p_client_uuid uuid,
  p_offline_created_at timestamptz,
  p_lines jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_line record;
  v_tx public.transactions%ROWTYPE;
  v_line_count integer := 0;
  v_existing_line_count integer := 0;
  v_amount numeric(14,2) := 0;
  v_net_amount numeric(14,2) := 0;
  v_vat_amount numeric(14,2) := 0;
  v_line_amount numeric(14,2);
  v_line_net numeric(14,2);
  v_line_vat numeric(14,2);
  v_single_vat_rate numeric(6,3);
  v_has_mixed_rates boolean := false;
  v_vat_rate numeric(6,3);
  v_client_name text;
  v_lines jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  IF p_client_uuid IS NULL THEN
    RAISE EXCEPTION 'A client_uuid is required for idempotent sale creation'
      USING ERRCODE = '22023';
  END IF;

  IF p_transaction_date IS NULL THEN
    RAISE EXCEPTION 'A transaction date is required'
      USING ERRCODE = '22023';
  END IF;

  p_doc_type := COALESCE(p_doc_type, 'simplified');
  p_payment_method := COALESCE(p_payment_method, 'cash');

  IF p_doc_type NOT IN ('simplified', 'invoice') THEN
    RAISE EXCEPTION 'Invalid sale document type'
      USING ERRCODE = '22023';
  END IF;

  IF p_payment_method NOT IN ('cash', 'card', 'transfer') THEN
    RAISE EXCEPTION 'Invalid payment method'
      USING ERRCODE = '22023';
  END IF;

  IF p_lines IS NULL OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Sale lines must be a JSON array'
      USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'A sale must contain at least one line'
      USING ERRCODE = '22023';
  END IF;

  -- Fast idempotency path for retries of an already committed sale.
  SELECT *
    INTO v_tx
  FROM public.transactions
  WHERE user_id = v_user_id
    AND client_uuid = p_client_uuid;

  IF FOUND THEN
    SELECT count(*)
      INTO v_existing_line_count
    FROM public.transaction_lines
    WHERE transaction_id = v_tx.id;

    IF v_existing_line_count = 0 THEN
      RAISE EXCEPTION
        'IDEMPOTENCY_CONFLICT_INCOMPLETE: existing sale has no lines; investigate before retrying';
    END IF;

    SELECT c.name
      INTO v_client_name
    FROM public.clients c
    WHERE c.id = v_tx.client_id;

    SELECT COALESCE(
      jsonb_agg(to_jsonb(tl) ORDER BY tl.id),
      '[]'::jsonb
    )
      INTO v_lines
    FROM public.transaction_lines tl
    WHERE tl.transaction_id = v_tx.id;

    RETURN to_jsonb(v_tx) || jsonb_build_object(
      'clients', jsonb_build_object('name', v_client_name),
      'transaction_lines', v_lines
    );
  END IF;

  -- Calculate each line using the same gross-price VAT model as the app.
  FOR v_line IN
    SELECT *
    FROM jsonb_to_recordset(p_lines) AS x(
      product_id bigint,
      description text,
      quantity numeric,
      unit_price numeric,
      vat_rate numeric
    )
  LOOP
    IF v_line.description IS NULL OR btrim(v_line.description) = '' THEN
      RAISE EXCEPTION 'Every sale line requires a description'
        USING ERRCODE = '22023';
    END IF;

    IF v_line.quantity IS NULL OR v_line.quantity <= 0 THEN
      RAISE EXCEPTION 'Sale line quantity must be greater than zero'
        USING ERRCODE = '22023';
    END IF;

    IF v_line.unit_price IS NULL OR v_line.unit_price < 0 THEN
      RAISE EXCEPTION 'Sale line price cannot be negative'
        USING ERRCODE = '22023';
    END IF;

    IF v_line.vat_rate IS NULL OR v_line.vat_rate < 0 THEN
      RAISE EXCEPTION 'Sale line VAT rate cannot be negative'
        USING ERRCODE = '22023';
    END IF;

    v_line_amount := round(v_line.unit_price * v_line.quantity, 2);
    v_line_net := round(
      v_line_amount / (1 + v_line.vat_rate / 100),
      2
    );
    v_line_vat := v_line_amount - v_line_net;

    v_amount := v_amount + v_line_amount;
    v_net_amount := v_net_amount + v_line_net;
    v_vat_amount := v_vat_amount + v_line_vat;

    IF v_line_count = 0 THEN
      v_single_vat_rate := v_line.vat_rate;
    ELSIF v_line.vat_rate IS DISTINCT FROM v_single_vat_rate THEN
      v_has_mixed_rates := true;
    END IF;

    v_line_count := v_line_count + 1;
  END LOOP;

  IF v_line_count = 0 THEN
    RAISE EXCEPTION 'A sale must contain at least one valid line'
      USING ERRCODE = '22023';
  END IF;

  v_vat_rate := CASE
    WHEN v_has_mixed_rates THEN NULL
    ELSE v_single_vat_rate
  END;

  -- The numbering and hash trigger runs as part of this same transaction.
  INSERT INTO public.transactions (
    user_id,
    client_id,
    amount,
    net_amount,
    vat_rate,
    vat_amount,
    description,
    transaction_date,
    doc_type,
    payment_method,
    client_uuid,
    offline_created_at
  )
  VALUES (
    v_user_id,
    p_client_id,
    v_amount,
    v_net_amount,
    v_vat_rate,
    v_vat_amount,
    NULLIF(p_description, ''),
    p_transaction_date,
    p_doc_type,
    p_payment_method,
    p_client_uuid,
    p_offline_created_at
  )
  ON CONFLICT (user_id, client_uuid)
    WHERE client_uuid IS NOT NULL
  DO NOTHING
  RETURNING * INTO v_tx;

  -- Handle a concurrent retry with the same client_uuid.
  IF NOT FOUND THEN
    SELECT *
      INTO v_tx
    FROM public.transactions
    WHERE user_id = v_user_id
      AND client_uuid = p_client_uuid;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Could not retrieve the existing idempotent sale';
    END IF;

    SELECT count(*)
      INTO v_existing_line_count
    FROM public.transaction_lines
    WHERE transaction_id = v_tx.id;

    IF v_existing_line_count = 0 THEN
      RAISE EXCEPTION
        'IDEMPOTENCY_CONFLICT_INCOMPLETE: existing sale has no lines; investigate before retrying';
    END IF;

    SELECT c.name
      INTO v_client_name
    FROM public.clients c
    WHERE c.id = v_tx.client_id;

    SELECT COALESCE(
      jsonb_agg(to_jsonb(tl) ORDER BY tl.id),
      '[]'::jsonb
    )
      INTO v_lines
    FROM public.transaction_lines tl
    WHERE tl.transaction_id = v_tx.id;

    RETURN to_jsonb(v_tx) || jsonb_build_object(
      'clients', jsonb_build_object('name', v_client_name),
      'transaction_lines', v_lines
    );
  END IF;

  -- Insert every line. Any failure rolls back the transaction and its counter.
  FOR v_line IN
    SELECT *
    FROM jsonb_to_recordset(p_lines) AS x(
      product_id bigint,
      description text,
      quantity numeric,
      unit_price numeric,
      vat_rate numeric
    )
  LOOP
    v_line_amount := round(v_line.unit_price * v_line.quantity, 2);
    v_line_net := round(
      v_line_amount / (1 + v_line.vat_rate / 100),
      2
    );
    v_line_vat := v_line_amount - v_line_net;

    INSERT INTO public.transaction_lines (
      transaction_id,
      user_id,
      product_id,
      description,
      quantity,
      unit_price,
      vat_rate,
      amount,
      net_amount,
      vat_amount
    )
    VALUES (
      v_tx.id,
      v_user_id,
      v_line.product_id,
      v_line.description,
      v_line.quantity,
      v_line.unit_price,
      v_line.vat_rate,
      v_line_amount,
      v_line_net,
      v_line_vat
    );
  END LOOP;

  SELECT c.name
    INTO v_client_name
  FROM public.clients c
  WHERE c.id = v_tx.client_id;

  SELECT COALESCE(
    jsonb_agg(to_jsonb(tl) ORDER BY tl.id),
    '[]'::jsonb
  )
    INTO v_lines
  FROM public.transaction_lines tl
  WHERE tl.transaction_id = v_tx.id;

  RETURN to_jsonb(v_tx) || jsonb_build_object(
    'clients', jsonb_build_object('name', v_client_name),
    'transaction_lines', v_lines
  );
END;
$$;

-- ---------------------------------------------------------------------
-- Atomic rectification creation
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_rectification_atomic(
  p_original_id bigint,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_original public.transactions%ROWTYPE;
  v_tx public.transactions%ROWTYPE;
  v_amount numeric(14,2);
  v_net_amount numeric(14,2);
  v_vat_amount numeric(14,2);
  v_vat_rate numeric(6,3);
  v_client_name text;
  v_lines jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_original
  FROM public.transactions
  WHERE id = p_original_id
    AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original transaction not found for this user'
      USING ERRCODE = '42501';
  END IF;

  v_amount := -abs(v_original.amount);
  v_vat_rate := COALESCE(v_original.vat_rate, 0);

  v_net_amount := CASE
    WHEN v_original.net_amount IS NOT NULL
      THEN -abs(v_original.net_amount)
    ELSE round(v_amount / (1 + v_vat_rate / 100), 2)
  END;

  v_vat_amount := CASE
    WHEN v_original.vat_amount IS NOT NULL
      THEN -abs(v_original.vat_amount)
    ELSE v_amount - v_net_amount
  END;

  INSERT INTO public.transactions (
    user_id,
    client_id,
    amount,
    net_amount,
    vat_rate,
    vat_amount,
    description,
    transaction_date,
    doc_type,
    payment_method,
    rectifies_id
  )
  VALUES (
    v_user_id,
    v_original.client_id,
    v_amount,
    v_net_amount,
    v_original.vat_rate,
    v_vat_amount,
    NULLIF(p_reason, ''),
    now(),
    'rectification',
    v_original.payment_method,
    v_original.id
  )
  RETURNING * INTO v_tx;

  -- Copy the original lines with negative quantities and amounts.
  INSERT INTO public.transaction_lines (
    transaction_id,
    user_id,
    product_id,
    description,
    quantity,
    unit_price,
    vat_rate,
    amount,
    net_amount,
    vat_amount
  )
  SELECT
    v_tx.id,
    v_user_id,
    tl.product_id,
    tl.description,
    -abs(tl.quantity),
    tl.unit_price,
    tl.vat_rate,
    -abs(tl.amount),
    -abs(tl.net_amount),
    -abs(tl.vat_amount)
  FROM public.transaction_lines tl
  WHERE tl.transaction_id = v_original.id
  ORDER BY tl.id;

  SELECT c.name
    INTO v_client_name
  FROM public.clients c
  WHERE c.id = v_tx.client_id;

  SELECT COALESCE(
    jsonb_agg(to_jsonb(tl) ORDER BY tl.id),
    '[]'::jsonb
  )
    INTO v_lines
  FROM public.transaction_lines tl
  WHERE tl.transaction_id = v_tx.id;

  RETURN to_jsonb(v_tx) || jsonb_build_object(
    'clients', jsonb_build_object('name', v_client_name),
    'transaction_lines', v_lines
  );
END;
$$;

-- ---------------------------------------------------------------------
-- RPC permissions
-- ---------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.create_sale_atomic(
  bigint, text, timestamptz, text, text, uuid, timestamptz, jsonb
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_sale_atomic(
  bigint, text, timestamptz, text, text, uuid, timestamptz, jsonb
) TO authenticated;

REVOKE ALL ON FUNCTION public.create_rectification_atomic(
  bigint, text
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_rectification_atomic(
  bigint, text
) TO authenticated;
