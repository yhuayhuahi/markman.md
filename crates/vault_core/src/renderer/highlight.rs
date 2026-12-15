//! Pure lightweight lexical syntax highlighter and Mermaid code-block emitter.

use std::fmt::Write as _;

/// Lexical token categories mapped to `<span class="tok-*">` classes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TokenClass {
    Keyword,
    String,
    Comment,
    Number,
    Type,
    Function,
    Operator,
}

impl TokenClass {
    fn css_class(self) -> &'static str {
        match self {
            Self::Keyword => "tok-keyword",
            Self::String => "tok-string",
            Self::Comment => "tok-comment",
            Self::Number => "tok-number",
            Self::Type => "tok-type",
            Self::Function => "tok-fn",
            Self::Operator => "tok-operator",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LangKind {
    Rust,
    JsTs,
    Python,
    Json,
    Toml,
    Yaml,
    Bash,
    Sql,
    HtmlXml,
    Css,
    CFamily,
}

impl LangKind {
    fn from_info(lang: &str) -> Option<Self> {
        match lang.to_ascii_lowercase().as_str() {
            "rust" | "rs" => Some(Self::Rust),
            "ts" | "typescript" | "js" | "javascript" => Some(Self::JsTs),
            "python" | "py" => Some(Self::Python),
            "json" => Some(Self::Json),
            "toml" => Some(Self::Toml),
            "yaml" | "yml" => Some(Self::Yaml),
            "bash" | "sh" => Some(Self::Bash),
            "sql" => Some(Self::Sql),
            "html" | "xml" => Some(Self::HtmlXml),
            "css" => Some(Self::Css),
            "c" | "cpp" | "go" | "java" => Some(Self::CFamily),
            _ => None,
        }
    }

    fn supports_slash_comments(self) -> bool {
        matches!(self, Self::Rust | Self::JsTs | Self::Css | Self::CFamily)
    }

    fn supports_hash_comments(self) -> bool {
        matches!(self, Self::Python | Self::Toml | Self::Yaml | Self::Bash)
    }

    fn supports_dash_comments(self) -> bool {
        matches!(self, Self::Sql)
    }

    fn is_keyword(self, word: &str) -> bool {
        match self {
            Self::Rust => matches!(
                word,
                "as" | "async" | "await" | "break" | "const" | "continue" | "crate" | "dyn"
                    | "else" | "enum" | "extern" | "false" | "fn" | "for" | "if" | "impl"
                    | "in" | "let" | "loop" | "match" | "mod" | "move" | "mut" | "pub"
                    | "ref" | "return" | "self" | "Self" | "static" | "struct" | "super"
                    | "trait" | "true" | "type" | "unsafe" | "use" | "where" | "while"
            ),
            Self::JsTs => matches!(
                word,
                "async" | "await" | "break" | "case" | "catch" | "class" | "const"
                    | "continue" | "debugger" | "default" | "delete" | "do" | "else"
                    | "enum" | "export" | "extends" | "false" | "finally" | "for"
                    | "function" | "if" | "implements" | "import" | "in" | "instanceof"
                    | "interface" | "let" | "new" | "null" | "of" | "private"
                    | "protected" | "public" | "readonly" | "return" | "static"
                    | "super" | "switch" | "this" | "throw" | "true" | "try" | "type"
                    | "typeof" | "undefined" | "var" | "void" | "while" | "yield"
            ),
            Self::Python => matches!(
                word,
                "False" | "None" | "True" | "and" | "as" | "assert" | "async" | "await"
                    | "break" | "class" | "continue" | "def" | "del" | "elif" | "else"
                    | "except" | "finally" | "for" | "from" | "global" | "if" | "import"
                    | "in" | "is" | "lambda" | "nonlocal" | "not" | "or" | "pass"
                    | "raise" | "return" | "try" | "while" | "with" | "yield"
            ),
            Self::Json => matches!(word, "true" | "false" | "null"),
            Self::Toml | Self::Yaml => matches!(word, "true" | "false" | "null"),
            Self::Bash => matches!(
                word,
                "case" | "do" | "done" | "elif" | "else" | "esac" | "fi" | "for"
                    | "function" | "if" | "in" | "local" | "return" | "then" | "until"
                    | "while" | "export"
            ),
            Self::Sql => matches!(
                word.to_ascii_uppercase().as_str(),
                "SELECT" | "FROM" | "WHERE" | "INSERT" | "INTO" | "VALUES" | "UPDATE"
                    | "SET" | "DELETE" | "CREATE" | "TABLE" | "DROP" | "ALTER" | "JOIN"
                    | "INNER" | "LEFT" | "RIGHT" | "ON" | "AS" | "AND" | "OR" | "NOT"
                    | "NULL" | "ORDER" | "BY" | "GROUP" | "HAVING" | "LIMIT" | "DISTINCT"
            ),
            Self::HtmlXml | Self::Css => matches!(
                word,
                "important" | "from" | "to" | "media" | "keyframes" | "import"
            ),
            Self::CFamily => matches!(
                word,
                "auto" | "break" | "case" | "class" | "const" | "continue" | "default"
                    | "defer" | "do" | "else" | "enum" | "extends" | "false" | "final"
                    | "for" | "func" | "go" | "if" | "implements" | "import" | "interface"
                    | "map" | "namespace" | "new" | "null" | "package" | "private"
                    | "protected" | "public" | "range" | "return" | "select" | "sizeof"
                    | "static" | "struct" | "switch" | "template" | "this" | "throw"
                    | "true" | "try" | "typedef" | "typename" | "using" | "var"
                    | "virtual" | "void" | "while"
            ),
        }
    }

    fn is_builtin_type(self, word: &str) -> bool {
        match self {
            Self::Rust => matches!(
                word,
                "bool" | "char" | "str" | "u8" | "u16" | "u32" | "u64" | "u128" | "usize"
                    | "i8" | "i16" | "i32" | "i64" | "i128" | "isize" | "f32" | "f64"
                    | "String" | "Vec" | "Option" | "Result" | "Box" | "BTreeMap"
                    | "HashMap"
            ),
            Self::JsTs => matches!(
                word,
                "string" | "number" | "boolean" | "unknown" | "never" | "any" | "object"
                    | "Promise" | "Array" | "Record" | "Map" | "Set"
            ),
            Self::Python => matches!(
                word,
                "int" | "float" | "str" | "bool" | "list" | "dict" | "set" | "tuple"
                    | "bytes" | "object"
            ),
            Self::CFamily => matches!(
                word,
                "int" | "long" | "short" | "char" | "float" | "double" | "bool"
                    | "string" | "size_t" | "uint8_t" | "uint32_t" | "uint64_t"
                    | "int32_t" | "int64_t" | "String" | "List" | "Map"
            ),
            _ => false,
        }
    }
}

/// Renders a fenced or indented code block to HTML according to `contracts/html-output.md`.
pub(crate) fn render_code_block(info: &str, code: &str) -> String {
    let lang = info.split_whitespace().next().unwrap_or("");
    if lang.is_empty() {
        return format!("<pre><code>{}</code></pre>\n", escape_html(code));
    }

    let safe_lang = escape_html(lang);
    if lang.eq_ignore_ascii_case("mermaid") {
        return format!(
            "<pre data-lang=\"{safe_lang}\" data-diagram=\"mermaid\"><code class=\"language-{safe_lang}\" data-lang=\"{safe_lang}\" data-diagram=\"mermaid\">{}</code></pre>\n",
            escape_html(code)
        );
    }

    let body = match LangKind::from_info(lang) {
        Some(kind) => highlight_tokens(kind, code),
        None => escape_html(code),
    };

    format!(
        "<pre data-lang=\"{safe_lang}\"><code class=\"language-{safe_lang}\" data-lang=\"{safe_lang}\">{body}</code></pre>\n"
    )
}

fn highlight_tokens(kind: LangKind, code: &str) -> String {
    let bytes = code.as_bytes();
    let len = bytes.len();
    let mut out = String::with_capacity(code.len() + code.len() / 4);
    let mut i = 0;

    while i < len {
        // Line comments
        if kind.supports_slash_comments() && bytes[i..].starts_with(b"//") {
            let end = find_line_end(bytes, i + 2);
            push_token(&mut out, TokenClass::Comment, &code[i..end]);
            i = end;
            continue;
        }
        if kind.supports_hash_comments() && bytes[i] == b'#' {
            let end = find_line_end(bytes, i + 1);
            push_token(&mut out, TokenClass::Comment, &code[i..end]);
            i = end;
            continue;
        }
        if kind.supports_dash_comments() && bytes[i..].starts_with(b"--") {
            let end = find_line_end(bytes, i + 2);
            push_token(&mut out, TokenClass::Comment, &code[i..end]);
            i = end;
            continue;
        }
        // Block comments
        if kind.supports_slash_comments() && bytes[i..].starts_with(b"/*") {
            let end = find_subslice(bytes, i + 2, b"*/").map_or(len, |p| p + 2);
            push_token(&mut out, TokenClass::Comment, &code[i..end]);
            i = end;
            continue;
        }
        if kind == LangKind::HtmlXml && bytes[i..].starts_with(b"<!--") {
            let end = find_subslice(bytes, i + 4, b"-->").map_or(len, |p| p + 3);
            push_token(&mut out, TokenClass::Comment, &code[i..end]);
            i = end;
            continue;
        }

        // Strings
        if bytes[i] == b'"'
            || (bytes[i] == b'\'' && kind != LangKind::Rust)
            || (bytes[i] == b'`' && matches!(kind, LangKind::JsTs | LangKind::Bash | LangKind::CFamily))
        {
            let quote = bytes[i];
            let end = scan_quoted(bytes, i + 1, quote);
            push_token(&mut out, TokenClass::String, &code[i..end]);
            i = end;
            continue;
        }

        // Numbers
        if bytes[i].is_ascii_digit() {
            let mut end = i + 1;
            while end < len
                && (bytes[end].is_ascii_alphanumeric()
                    || bytes[end] == b'_'
                    || (bytes[end] == b'.'
                        && bytes.get(end + 1).is_some_and(u8::is_ascii_digit)))
            {
                end += 1;
            }
            push_token(&mut out, TokenClass::Number, &code[i..end]);
            i = end;
            continue;
        }

        // Identifiers / Keywords / Types / Functions
        if bytes[i].is_ascii_alphabetic() || bytes[i] == b'_' {
            let mut end = i + 1;
            while end < len && (bytes[end].is_ascii_alphanumeric() || bytes[end] == b'_') {
                end += 1;
            }
            let word = &code[i..end];
            if kind.is_keyword(word) {
                push_token(&mut out, TokenClass::Keyword, word);
            } else if is_followed_by_paren(bytes, end) {
                push_token(&mut out, TokenClass::Function, word);
            } else if kind.is_builtin_type(word)
                || word.as_bytes()[0].is_ascii_uppercase()
                    && word.bytes().any(|b| b.is_ascii_lowercase())
            {
                push_token(&mut out, TokenClass::Type, word);
            } else {
                out.push_str(word);
            }
            i = end;
            continue;
        }

        // Operators
        if is_operator_byte(bytes[i]) {
            let mut end = i + 1;
            while end < len
                && is_operator_byte(bytes[end])
                && !bytes[end..].starts_with(b"//")
                && !bytes[end..].starts_with(b"/*")
                && !bytes[end..].starts_with(b"--")
            {
                end += 1;
            }
            push_token(&mut out, TokenClass::Operator, &code[i..end]);
            i = end;
            continue;
        }

        // Plain ASCII or UTF-8 character
        let ch_len = code[i..].chars().next().map_or(1, char::len_utf8);
        push_escaped(&mut out, &code[i..i + ch_len]);
        i += ch_len;
    }

    out
}

fn find_line_end(bytes: &[u8], start: usize) -> usize {
    bytes[start..]
        .iter()
        .position(|&b| b == b'\n')
        .map_or(bytes.len(), |pos| start + pos)
}

fn find_subslice(haystack: &[u8], start: usize, needle: &[u8]) -> Option<usize> {
    haystack[start..]
        .windows(needle.len())
        .position(|w| w == needle)
        .map(|pos| start + pos)
}

fn scan_quoted(bytes: &[u8], start: usize, quote: u8) -> usize {
    let mut i = start;
    while i < bytes.len() {
        if bytes[i] == b'\\' {
            i = (i + 2).min(bytes.len());
            continue;
        }
        if bytes[i] == quote {
            return i + 1;
        }
        if bytes[i] == b'\n' && quote != b'`' {
            return i;
        }
        i += 1;
    }
    bytes.len()
}

fn is_followed_by_paren(bytes: &[u8], mut idx: usize) -> bool {
    while idx < bytes.len() && (bytes[idx] == b' ' || bytes[idx] == b'\t') {
        idx += 1;
    }
    bytes.get(idx) == Some(&b'(')
}

fn is_operator_byte(b: u8) -> bool {
    matches!(
        b,
        b'+' | b'-' | b'*' | b'/' | b'=' | b'!' | b'<' | b'>' | b'&' | b'|' | b'^' | b'%' | b'~'
            | b':' | b'?'
    )
}

fn push_token(out: &mut String, class: TokenClass, text: &str) {
    let _ = write!(out, "<span class=\"{}\">", class.css_class());
    push_escaped(out, text);
    out.push_str("</span>");
}

pub(crate) fn escape_html(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    push_escaped(&mut out, text);
    out
}

fn push_escaped(out: &mut String, text: &str) {
    for ch in text.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            other => out.push(other),
        }
    }
}
