//! Pure lightweight YAML frontmatter parser with zero external YAML dependencies.

use crate::domain::PropertyValue;
use std::collections::BTreeMap;

/// Parses the inner YAML text of a closed frontmatter block into `PropertyValue` entries.
///
/// Malformed YAML returns an empty map without panicking. Keys with `null` values are omitted,
/// heterogeneous lists are coerced to `PropertyValue::List(Vec<String>)`, and nested objects are
/// serialized as compact `PropertyValue::String`.
pub(crate) fn parse_frontmatter(yaml: &str) -> BTreeMap<String, PropertyValue> {
    let lines: Vec<&str> = yaml.lines().collect();
    let mut map = BTreeMap::new();
    let mut idx = 0;

    while idx < lines.len() {
        let raw = lines[idx];
        if raw.starts_with('\t') {
            return BTreeMap::new();
        }
        let trimmed = raw.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            idx += 1;
            continue;
        }
        let indent = raw.len() - raw.trim_start_matches(' ').len();
        if indent != 0 {
            return BTreeMap::new();
        }

        let Some((key_raw, val_raw)) = split_key_value(trimmed) else {
            return BTreeMap::new();
        };
        let key = unquote_key(key_raw.trim());
        if key.is_empty() {
            return BTreeMap::new();
        }

        let val_trimmed = strip_inline_comment(val_raw.trim());
        if val_trimmed.is_empty() {
            let (nested, next_idx) = match parse_indented_block(&lines, idx + 1, indent) {
                Ok(res) => res,
                Err(()) => return BTreeMap::new(),
            };
            idx = next_idx;
            if let Some(prop) = nested {
                map.insert(key, prop);
            }
            continue;
        }

        if val_trimmed == "|" || val_trimmed == ">" || val_trimmed == "|-" || val_trimmed == ">-" {
            let (text, next_idx) = collect_block_scalar(&lines, idx + 1, indent);
            idx = next_idx;
            map.insert(key, PropertyValue::String(text));
            continue;
        }

        match parse_inline_value(val_trimmed) {
            Ok(Some(prop)) => {
                map.insert(key, prop);
            }
            Ok(None) => {}
            Err(()) => return BTreeMap::new(),
        }
        idx += 1;
    }

    map
}

fn split_key_value(line: &str) -> Option<(&str, &str)> {
    let mut in_single = false;
    let mut in_double = false;
    let mut escaped = false;
    for (i, ch) in line.char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        match ch {
            '\\' if in_double => escaped = true,
            '"' if !in_single => in_double = !in_double,
            '\'' if !in_double => in_single = !in_single,
            ':' if !in_single && !in_double => {
                let rest = &line[i + 1..];
                if rest.is_empty() || rest.starts_with(' ') || rest.starts_with('\t') {
                    return Some((&line[..i], rest));
                }
            }
            _ => {}
        }
    }
    None
}

fn unquote_key(key: &str) -> String {
    if let Some(inner) = strip_quotes(key) {
        inner
    } else {
        key.to_string()
    }
}

fn strip_inline_comment(s: &str) -> &str {
    let mut in_single = false;
    let mut in_double = false;
    let mut escaped = false;
    let bytes = s.as_bytes();
    for (i, ch) in s.char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        match ch {
            '\\' if in_double => escaped = true,
            '"' if !in_single => in_double = !in_double,
            '\'' if !in_double => in_single = !in_single,
            '#' if !in_single && !in_double && (i == 0 || bytes[i - 1].is_ascii_whitespace()) => {
                return s[..i].trim_end();
            }
            _ => {}
        }
    }
    s
}

fn strip_quotes(s: &str) -> Option<String> {
    if s.len() >= 2 && s.starts_with('"') && s.ends_with('"') {
        let inner = &s[1..s.len() - 1];
        let mut out = String::with_capacity(inner.len());
        let mut chars = inner.chars();
        while let Some(ch) = chars.next() {
            if ch == '\\' {
                match chars.next() {
                    Some('n') => out.push('\n'),
                    Some('t') => out.push('\t'),
                    Some('r') => out.push('\r'),
                    Some('"') => out.push('"'),
                    Some('\\') => out.push('\\'),
                    Some(other) => {
                        out.push('\\');
                        out.push(other);
                    }
                    None => return None,
                }
            } else {
                out.push(ch);
            }
        }
        return Some(out);
    }
    if s.len() >= 2 && s.starts_with('\'') && s.ends_with('\'') {
        let inner = &s[1..s.len() - 1];
        return Some(inner.replace("''", "'"));
    }
    None
}

fn is_null_scalar(s: &str) -> bool {
    matches!(s, "null" | "Null" | "NULL" | "~")
}

fn parse_inline_value(s: &str) -> Result<Option<PropertyValue>, ()> {
    if s.starts_with('[') {
        if !s.ends_with(']') {
            return Err(());
        }
        let items = split_flow_items(&s[1..s.len() - 1])?;
        let coerced = items
            .into_iter()
            .filter_map(|item| coerce_flow_item_to_string(item.trim()))
            .collect();
        return Ok(Some(PropertyValue::List(coerced)));
    }
    if s.starts_with('{') {
        if !s.ends_with('}') {
            return Err(());
        }
        // Validate balanced braces/quotes inside flow map and serialize compactly.
        let pairs = split_flow_items(&s[1..s.len() - 1])?;
        let mut parts = Vec::with_capacity(pairs.len());
        for pair in pairs {
            let p = pair.trim();
            if p.is_empty() {
                continue;
            }
            if !p.contains(':') {
                return Err(());
            }
            parts.push(p.to_string());
        }
        return Ok(Some(PropertyValue::String(format!("{{{}}}", parts.join(", ")))));
    }
    if (s.starts_with('"') || s.starts_with('\'')) && strip_quotes(s).is_none() {
        return Err(());
    }
    if let Some(unquoted) = strip_quotes(s) {
        return Ok(Some(PropertyValue::String(unquoted)));
    }
    if is_null_scalar(s) {
        return Ok(None);
    }
    if s == "true" {
        return Ok(Some(PropertyValue::Bool(true)));
    }
    if s == "false" {
        return Ok(Some(PropertyValue::Bool(false)));
    }
    if let Ok(num) = s.parse::<f64>()
        && num.is_finite()
        && !s.starts_with('+')
    {
        return Ok(Some(PropertyValue::Number(num)));
    }
    Ok(Some(PropertyValue::String(s.to_string())))
}

fn coerce_flow_item_to_string(item: &str) -> Option<String> {
    if item.is_empty() || is_null_scalar(item) {
        return None;
    }
    if let Some(unquoted) = strip_quotes(item) {
        return Some(unquoted);
    }
    Some(item.to_string())
}

fn split_flow_items(inner: &str) -> Result<Vec<&str>, ()> {
    let mut items = Vec::new();
    let mut start = 0;
    let mut depth_bracket = 0usize;
    let mut depth_brace = 0usize;
    let mut in_single = false;
    let mut in_double = false;
    let mut escaped = false;

    for (i, ch) in inner.char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        match ch {
            '\\' if in_double => escaped = true,
            '"' if !in_single => in_double = !in_double,
            '\'' if !in_double => in_single = !in_single,
            '[' if !in_single && !in_double => depth_bracket += 1,
            ']' if !in_single && !in_double => {
                depth_bracket = depth_bracket.checked_sub(1).ok_or(())?;
            }
            '{' if !in_single && !in_double => depth_brace += 1,
            '}' if !in_single && !in_double => {
                depth_brace = depth_brace.checked_sub(1).ok_or(())?;
            }
            ',' if !in_single && !in_double && depth_bracket == 0 && depth_brace == 0 => {
                items.push(&inner[start..i]);
                start = i + 1;
            }
            _ => {}
        }
    }
    if in_single || in_double || depth_bracket != 0 || depth_brace != 0 {
        return Err(());
    }
    let tail = &inner[start..];
    if !tail.trim().is_empty() {
        items.push(tail);
    }
    Ok(items)
}

fn parse_indented_block(
    lines: &[&str],
    start: usize,
    parent_indent: usize,
) -> Result<(Option<PropertyValue>, usize), ()> {
    let mut idx = start;
    while idx < lines.len() {
        let t = lines[idx].trim();
        if t.is_empty() || t.starts_with('#') {
            idx += 1;
        } else {
            break;
        }
    }
    if idx >= lines.len() {
        return Ok((None, idx));
    }
    if lines[idx].starts_with('\t') {
        return Err(());
    }
    let child_indent = lines[idx].len() - lines[idx].trim_start_matches(' ').len();
    if child_indent <= parent_indent {
        return Ok((None, idx));
    }

    let first_trimmed = lines[idx].trim();
    if first_trimmed.starts_with("- ") || first_trimmed == "-" {
        let mut items = Vec::new();
        while idx < lines.len() {
            let raw = lines[idx];
            if raw.starts_with('\t') {
                return Err(());
            }
            let t = raw.trim();
            if t.is_empty() || t.starts_with('#') {
                idx += 1;
                continue;
            }
            let indent = raw.len() - raw.trim_start_matches(' ').len();
            if indent <= parent_indent {
                break;
            }
            if indent == child_indent {
                let Some(rest) = t.strip_prefix('-') else {
                    break;
                };
                let item_raw = strip_inline_comment(rest.trim());
                if !item_raw.is_empty() && !is_null_scalar(item_raw) {
                    if (item_raw.starts_with('"') || item_raw.starts_with('\''))
                        && strip_quotes(item_raw).is_none()
                    {
                        return Err(());
                    }
                    let item_str = strip_quotes(item_raw).unwrap_or_else(|| item_raw.to_string());
                    items.push(item_str);
                }
            }
            idx += 1;
        }
        return Ok((Some(PropertyValue::List(items)), idx));
    }

    // Nested YAML object -> serialize compactly as String.
    let mut nested_parts = Vec::new();
    while idx < lines.len() {
        let raw = lines[idx];
        if raw.starts_with('\t') {
            return Err(());
        }
        let t = raw.trim();
        if t.is_empty() || t.starts_with('#') {
            idx += 1;
            continue;
        }
        let indent = raw.len() - raw.trim_start_matches(' ').len();
        if indent <= parent_indent {
            break;
        }
        let clean = strip_inline_comment(t);
        nested_parts.push(clean.to_string());
        idx += 1;
    }
    if nested_parts.is_empty() {
        Ok((None, idx))
    } else {
        Ok((
            Some(PropertyValue::String(format!("{{{}}}", nested_parts.join(", ")))),
            idx,
        ))
    }
}

fn collect_block_scalar(lines: &[&str], start: usize, parent_indent: usize) -> (String, usize) {
    let mut idx = start;
    let mut collected = Vec::new();
    while idx < lines.len() {
        let raw = lines[idx];
        if raw.trim().is_empty() {
            collected.push("");
            idx += 1;
            continue;
        }
        let indent = raw.len() - raw.trim_start_matches(' ').len();
        if indent <= parent_indent {
            break;
        }
        collected.push(raw.trim_start());
        idx += 1;
    }
    (collected.join("\n").trim_end().to_string(), idx)
}
