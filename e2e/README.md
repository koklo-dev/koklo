# End-to-end tests

Browser and full-stack tests that run Koklo as a user would: the stack launcher, the screen scenarios and the
comparison of screens with their reference boards. They use the fakes (`@koklo/domain/testing`,
`@koklo/llm/testing`), which shipped code never imports.

This folder is a single workspace package once its first test lands.
