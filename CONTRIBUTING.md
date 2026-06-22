# Contributing to The Planning Bord

Thank you for your interest in contributing to The Planning Bord!

## Code of Conduct

By participating in this project, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md). Please read it before contributing.

## How Can I Contribute?

### Reporting Bugs

1. **Check existing issues** - Search to see if the bug has been reported
2. **Create a new issue** - Use the bug report template
3. **Include details**:
   - Clear description
   - Steps to reproduce
   - Expected vs actual behavior
   - Screenshots if applicable
   - Your environment (OS, app version)

### Suggesting Features

1. **Search existing suggestions** - Avoid duplicates
2. **Use feature request template** - Provide clear use case
3. **Explain why** - How will this help users?

### Pull Requests

1. **Fork the repository**
2. **Create a feature branch**:
   ```bash
   git checkout -b feature/amazing-feature
   ```
3. **Make your changes**
4. **Write tests** if applicable
5. **Commit with clear messages**:
   ```bash
   git commit -m "Add amazing feature"
   ```
6. **Push to your fork**:
   ```bash
   git push origin feature/amazing-feature
   ```
7. **Submit a Pull Request**

## Development Setup

### Prerequisites

- Node.js 18+
- Rust (latest stable) with `cargo install tauri-cli --version "^2.0"`
- .NET 8.0 SDK
- PostgreSQL 14+ (for development)

> **Note:** The first run will initialize the database automatically. Ensure PostgreSQL is running before `npm run tauri dev`.

### Local Development

```bash
# Clone the repository
git clone https://github.com/the-planning-bord/the-planning-bord.git
cd the-planning-bord

# Install dependencies
npm install

# Run in development mode
npm run tauri dev
```

### Running Tests

> **Important:** Always run tests before submitting a Pull Request. Both Rust and .NET test suites must pass.

```bash
# Rust tests (backend logic, DB operations, GL posting)
cd src-tauri
cargo test

# .NET tests (frontend services, Blazor components)
cd src
dotnet test
```

If you add a new module (model + service + page), include at least a smoke test for the service layer in both Rust and C#.

## Style Guides

### Code Style

- **Rust**: Follow `rustfmt` formatting
- **C#**: Follow standard .NET conventions
- **Blazor**: Use Razor best practices
- **JavaScript**: Use ES6+ patterns

### Git Commit Messages

- Use present tense ("Add feature" not "Added feature")
- Use 50 characters or less for subject
- Reference issues in body: "Closes #123"

### Documentation

- Update docs for any changed functionality
- Add comments for complex code
- Keep README.md updated

## Recognition

Contributors will be listed in our README.md and on our website.

## Questions?

- Open a discussion in GitHub Discussions
- Email: support@theplanningbord.com
- Check our documentation at https://theplanningbord.com/docs

We appreciate all contributions, whether big or small!
