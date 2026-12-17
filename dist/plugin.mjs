import { definePlugin, defineRule } from "@oxlint/plugins";
import { existsSync, globSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, matchesGlob, posix, relative, resolve, sep } from "node:path";
import { z } from "zod";
import { ResolverFactory } from "oxc-resolver";
import { parse } from "@babel/parser";
import { getBindingIdentifiers, isFunction, isScopable, traverse } from "@babel/types";
import { parse as parse$1 } from "jsonc-parser";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
// src/lib/directory-entries.ts
function directoryEntries(directory, recursive = false) {
	return existsSync(directory) ? readdirSync(directory, {
		recursive,
		withFileTypes: true
	}) : [];
}
// src/lib/allowlist.ts
const allowlistProperties = { allow: {
	type: "object",
	additionalProperties: {
		type: "integer",
		minimum: 1
	}
} };
const allowlistSchema = [{
	type: "object",
	properties: allowlistProperties,
	additionalProperties: false
}];
const allowlistOptions = z.tuple([z.object({ allow: z.record(z.string(), z.int().min(1)).optional() })]).or(z.tuple([]));
function allowance(context) {
	const filename = context.physicalFilename.replaceAll("\\", "/");
	const [options] = allowlistOptions.parse(context.options);
	return Object.entries(options?.allow ?? {}).find(([path]) => filename === path || filename.endsWith(`/${path}`));
}
function allowedCount(context) {
	return allowance(context)?.[1] ?? 0;
}
function reportAllowed(context, program, violations, messageId, data, messageForNode) {
	const [path, count] = allowance(context) ?? ["", 0];
	if (violations.length < count) {
		context.report({
			node: program,
			messageId: "stale",
			data: {
				path,
				count: String(violations.length)
			}
		});
		return;
	}
	if (violations.length === count) return;
	for (const node of violations) context.report({
		node,
		messageId: messageForNode?.(node) ?? messageId,
		data: data?.(node)
	});
}
// src/lib/size-policy.ts
const sourceExtension = /\.[cm]?[jt]sx?$/u;
const testName$1 = /\.(?:test|e2e|test-utils|fixture)\.[cm]?[jt]sx?$/u;
const generatedName = /(?:^|[.-])generated(?:[.-]|$)/u;
const testDirectories$4 = /* @__PURE__ */ new Set([
	"test",
	"tests",
	"__tests__",
	"e2e"
]);
const generatedDirectories = /* @__PURE__ */ new Set(["generated", "__generated__"]);
const generatedHeader = /@generated|DO NOT EDIT/u;
const sizeSchema = [{
	type: "object",
	properties: {
		max: {
			type: "integer",
			minimum: 1
		},
		allow: {
			type: "object",
			additionalProperties: {
				type: "integer",
				minimum: 1
			}
		}
	},
	additionalProperties: false
}];
const sizeOptions = z.tuple([z.object({
	max: z.int().min(1).optional(),
	allow: z.record(z.string(), z.int().min(1)).optional()
})]).or(z.tuple([]));
function isSourceFile(path) {
	return sourceExtension.test(path) && !path.endsWith(".d.ts");
}
function isTestFile(path) {
	const segments = path.replaceAll("\\", "/").split("/");
	return testName$1.test(basename(path)) || segments.slice(0, -1).some((part) => testDirectories$4.has(part));
}
function isGeneratedPath(path) {
	const segments = path.replaceAll("\\", "/").split("/");
	return generatedName.test(basename(path)) || segments.slice(0, -1).some((part) => generatedDirectories.has(part));
}
function isGeneratedSource(path, text) {
	return isGeneratedPath(path) || generatedHeader.test(text.split("\n", 5).join("\n"));
}
function isCountedSource(path) {
	return isSourceFile(path) && !isTestFile(path) && !isGeneratedPath(path);
}
function sizePolicy(context, defaultMax, subject) {
	const [options] = sizeOptions.parse(context.options);
	const filename = context.physicalFilename.replaceAll("\\", "/");
	const path = subject === "directory" ? dirname(filename) : filename;
	const [entry, allowed] = Object.entries(options?.allow ?? {}).find(([key]) => path === key || path.endsWith(`/${key}`)) ?? [];
	return {
		max: options?.max ?? defaultMax,
		path: entry,
		allowed
	};
}
// src/layout/allowance.ts
const allowanceOptions = z.tuple([z.looseObject({ allow: z.record(z.string(), z.int().min(1)).optional() })]).or(z.tuple([]));
function allowances(context) {
	const [options] = allowanceOptions.parse(context.options);
	return Object.entries(options?.allow ?? {});
}
function isEntryFor(cwd, path, entry) {
	return relative(cwd, path).replaceAll("\\", "/") === entry;
}
// src/layout/no-prefix-cluster.ts
const minimum = 3;
const moduleFile = /\.(?:[cm]?[jt]sx?|tf|hcl|go|rs|py|php|sql|sh)$/u;
const lintedFile$1 = /\.[cm]?[jt]sx?$/u;
const routes = /\/src\/routes(?:\/|$)/u;
const testDirectories$3 = /* @__PURE__ */ new Set([
	"test",
	"tests",
	"__tests__"
]);
const verbs = /* @__PURE__ */ new Set([
	"add",
	"apply",
	"archive",
	"assert",
	"authenticate",
	"build",
	"check",
	"compute",
	"create",
	"delete",
	"ensure",
	"fetch",
	"format",
	"from",
	"get",
	"has",
	"is",
	"link",
	"list",
	"load",
	"make",
	"mark",
	"merge",
	"no",
	"parse",
	"prepare",
	"read",
	"record",
	"remove",
	"render",
	"resolve",
	"restore",
	"run",
	"seed",
	"send",
	"set",
	"subscribe",
	"sync",
	"to",
	"unlink",
	"unsubscribe",
	"update",
	"use",
	"verify",
	"with",
	"wrap",
	"write"
]);
function moduleName(file) {
	return file.slice(0, file.indexOf("."));
}
function singular(name) {
	return name.toLowerCase().replace(/^[-_$]/u, "").replace(/ies$/u, "y").replace(/s$/u, "");
}
function stutters(directory, stem) {
	const name = singular(stem);
	return directory.split("/").filter((part) => !testDirectories$3.has(part)).slice(-3).some((part) => singular(part).split("-").includes(name));
}
function clusters(directory, files) {
	const modules = new Set(files.map((file) => moduleName(file)));
	const stems = /* @__PURE__ */ new Map();
	for (const name of modules) if (name.indexOf("-") > 0) {
		const stem = name.slice(0, name.indexOf("-"));
		stems.set(stem, /* @__PURE__ */ new Set([...stems.get(stem) ?? [], name]));
	}
	return new Map([...stems].flatMap(([stem, prefixed]) => prefixed.size >= minimum && !verbs.has(stem) && !stutters(directory, stem) && files.some((file) => lintedFile$1.test(file) && (prefixed.has(moduleName(file)) || moduleName(file) === stem)) ? [[stem, prefixed.size + (modules.has(stem) ? 1 : 0)]] : []));
}
const noPrefixCluster = defineRule({
	meta: {
		type: "suggestion",
		schema: allowlistSchema,
		docs: { description: `Group ${minimum} or more sibling modules that share a <prefix>- stem into a folder.` },
		messages: {
			cluster: "{{count}} modules in {{directory}} share the {{stem}}- prefix. Group them in a {{stem}}/ folder.",
			grown: "{{cluster}} grew to {{count}} modules; its no-prefix-cluster allowlist entry permits {{allowed}}. Group them in a {{stem}}/ folder instead of raising the entry.",
			stale: "{{cluster}} now has {{count}} modules; lower its no-prefix-cluster allowlist entry from {{allowed}} to {{count}}.",
			resolved: "{{cluster}} is no longer a prefix cluster; remove its no-prefix-cluster allowlist entry."
		}
	},
	create(context) {
		return { Program(program) {
			const filename = context.physicalFilename.replaceAll("\\", "/");
			const directory = dirname(filename);
			if (routes.test(directory)) return;
			const files = directoryEntries(directory).filter((entry) => entry.isFile() && moduleFile.test(entry.name)).map((entry) => entry.name).toSorted();
			if (files.find((file) => lintedFile$1.test(file) && !/\.d\.[cm]?ts$/u.test(file) && !isGeneratedPath(file)) !== basename(filename)) return;
			const counts = clusters(directory, files);
			const listed = new Map(allowances(context).flatMap(([entry, allowed]) => {
				const stem = /(?<stem>[^/]+)-\*$/u.exec(entry)?.groups?.["stem"];
				return stem !== void 0 && isEntryFor(context.cwd, `${directory}/${stem}-*`, entry) ? [[stem, {
					entry,
					allowed
				}]] : [];
			}));
			for (const stem of /* @__PURE__ */ new Set([...counts.keys(), ...listed.keys()])) {
				const count = counts.get(stem) ?? 0;
				const allowed = listed.get(stem)?.allowed;
				const data = {
					cluster: listed.get(stem)?.entry ?? `${directory}/${stem}-*`,
					directory: relative(context.cwd, directory) || ".",
					stem,
					count: String(count),
					allowed: String(allowed)
				};
				if (allowed === void 0) context.report({
					node: program,
					messageId: "cluster",
					data
				});
				else if (count > allowed) context.report({
					node: program,
					messageId: "grown",
					data
				});
				else if (count === 0) context.report({
					node: program,
					messageId: "resolved",
					data
				});
				else if (count < allowed) context.report({
					node: program,
					messageId: "stale",
					data
				});
			}
		} };
	}
});
// src/layout/no-scripts-directory.ts
const lintedFile = /\.[cm]?[jt]sx?$/u;
function scriptsDirectory(root, filename) {
	const parts = relative(root, filename).split(sep);
	if (parts[0] === ".." || parts.includes("node_modules")) return;
	const index = parts.findIndex((part, position) => position < parts.length - 1 && part === "scripts");
	return index === -1 ? void 0 : join(root, ...parts.slice(0, index + 1));
}
function scriptsDirectoryFiles(directory) {
	const files = [];
	const pending = [directory];
	for (let current = pending.pop(); current; current = pending.pop()) for (const entry of directoryEntries(current)) {
		if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
		const path = join(current, entry.name);
		if (entry.isDirectory()) pending.push(path);
		else if (entry.isFile()) files.push(path);
	}
	return files.toSorted();
}
const noScriptsDirectory = defineRule({
	meta: {
		type: "suggestion",
		schema: allowlistSchema,
		docs: { description: "Keep code out of scripts folders: use the framework, vendor CLI or maintained GitHub Action that owns the job, or put the code in the package that owns it." },
		messages: {
			forbidden: "{{directory}} is a scripts folder. Use the native feature of the framework, vendor CLI or maintained GitHub Action that owns this job; when none covers it, put the code in the package that owns the behaviour.",
			grown: "{{directory}} holds {{count}} files; its no-scripts-directory allowlist entry permits {{allowed}}. Remove files from scripts folders instead of raising the entry.",
			stale: "{{directory}} now holds {{count}} files; lower its no-scripts-directory allowlist entry from {{allowed}} to {{count}}."
		}
	},
	create(context) {
		return { Program(program) {
			const filename = context.physicalFilename;
			const directory = scriptsDirectory(context.cwd, filename);
			if (directory === void 0) return;
			const [entry, allowed] = allowances(context).find(([candidate]) => isEntryFor(context.cwd, directory, candidate)) ?? [];
			if (allowed === void 0) {
				context.report({
					node: program,
					messageId: "forbidden",
					data: { directory: relative(context.cwd, directory) }
				});
				return;
			}
			const files = scriptsDirectoryFiles(directory);
			if (files.find((file) => lintedFile.test(file)) !== filename) return;
			const data = {
				directory: entry,
				count: String(files.length),
				allowed: String(allowed)
			};
			if (files.length > allowed) context.report({
				node: program,
				messageId: "grown",
				data
			});
			else if (files.length < allowed) context.report({
				node: program,
				messageId: "stale",
				data
			});
		} };
	}
});
// src/lib/canonical-path.ts
function canonicalPath(file) {
	const missing = [];
	let existing = file;
	while (!existsSync(existing) && dirname(existing) !== existing) {
		missing.unshift(basename(existing));
		existing = dirname(existing);
	}
	return join(realpathSync(existing), ...missing);
}
// src/lib/test-owner.ts
const companion = /\.(?:test|e2e|fixture|test-utils)\./u;
const testDirectories$2 = /* @__PURE__ */ new Set([
	"test",
	"tests",
	"__tests__"
]);
const resolverOptions = {
	tsconfig: "auto",
	symlinks: false,
	extensions: [
		".ts",
		".tsx",
		".mts",
		".cts",
		".js",
		".jsx",
		".mjs",
		".cjs"
	],
	extensionAlias: {
		".js": [
			".ts",
			".tsx",
			".js"
		],
		".mjs": [".mts", ".mjs"],
		".cjs": [".cts", ".cjs"]
	}
};
const resolvers = {
	import: new ResolverFactory({
		...resolverOptions,
		conditionNames: [
			"monorepo",
			"import",
			"node",
			"default"
		]
	}),
	require: new ResolverFactory({
		...resolverOptions,
		conditionNames: [
			"monorepo",
			"require",
			"node",
			"default"
		]
	})
};
function requireBindings(file) {
	const scopes = /* @__PURE__ */ new WeakSet();
	traverse(file, (node, ancestors) => {
		if (isFunction(node)) {
			if (node.params.some((parameter) => Object.hasOwn(getBindingIdentifiers(parameter), "require")) || node.type === "FunctionExpression" && node.id?.name === "require") scopes.add(node);
		} else if (node.type === "CatchClause" && node.param && Object.hasOwn(getBindingIdentifiers(node.param), "require") || node.type === "ClassExpression" && node.id?.name === "require" || node.type === "WithStatement") scopes.add(node);
		if (!(node.type === "VariableDeclaration" || node.type === "FunctionDeclaration" || node.type === "ClassDeclaration" || node.type === "ImportDeclaration" && node.importKind !== "type" || node.type === "TSImportEqualsDeclaration" && node.importKind !== "type") || !Object.hasOwn(getBindingIdentifiers(node, false, true), "require")) return;
		const owner = ancestors.findLast(({ node: parent }) => node.type === "VariableDeclaration" && node.kind === "var" ? isFunction(parent) || parent.type === "Program" || parent.type === "StaticBlock" || parent.type === "TSModuleBlock" : isScopable(parent));
		if (owner) scopes.add(owner.node);
	});
	return scopes;
}
function packageDirectory(directory) {
	let current = directory;
	while (!existsSync(join(current, "package.json"))) {
		const parent = dirname(current);
		if (parent === current) return current;
		current = parent;
	}
	return current;
}
function fileImports(filename, text = readFileSync(filename, "utf8")) {
	const imports = [];
	let file;
	try {
		file = parse(text, {
			sourceType: "unambiguous",
			plugins: ["typescript", "jsx"]
		});
	} catch (error) {
		if (error instanceof SyntaxError) return;
		throw error;
	}
	const bindings = requireBindings(file);
	traverse(file, (node, ancestors) => {
		if (node.type === "ImportDeclaration") {
			if (!(node.importKind === "type" || node.specifiers.length > 0 && node.specifiers.every((specifier) => specifier.type === "ImportSpecifier" && specifier.importKind === "type"))) imports.push({
				specifier: node.source.value,
				mode: "import"
			});
		} else if ((node.type === "ExportNamedDeclaration" || node.type === "ExportAllDeclaration") && node.exportKind !== "type" && node.source) {
			if (!(node.type === "ExportNamedDeclaration" && node.specifiers.length > 0 && node.specifiers.every((specifier) => specifier.type === "ExportSpecifier" && specifier.exportKind === "type"))) imports.push({
				specifier: node.source.value,
				mode: "import"
			});
		} else if (node.type === "ImportExpression" && node.source.type === "StringLiteral") imports.push({
			specifier: node.source.value,
			mode: "import"
		});
		else if (node.type === "CallExpression" && node.callee.type === "Identifier" && node.callee.name === "require" && node.arguments.length === 1 && node.arguments[0]?.type === "StringLiteral" && !ancestors.some(({ node: parent }) => bindings.has(parent))) imports.push({
			specifier: node.arguments[0].value,
			mode: "require"
		});
		else if (node.type === "TSImportEqualsDeclaration" && node.importKind !== "type" && node.moduleReference.type === "TSExternalModuleReference") imports.push({
			specifier: node.moduleReference.expression.value,
			mode: "require"
		});
	});
	return imports;
}
function companionDirectory(filename, source) {
	const parts = relative(source, dirname(filename)).split(sep);
	const support = parts.findIndex((part) => testDirectories$2.has(part));
	return support === -1 ? dirname(filename) : join(source, ...parts.slice(0, support));
}
function localModules(importer, directory, specifiers) {
	return specifiers.flatMap(({ specifier, mode }) => {
		const target = resolvers[mode].resolveFileSync(importer, specifier).path;
		if (!target?.startsWith(`${directory}${sep}`) || !/\.[cm]?[jt]sx?$/u.test(target) || /\.d\.[cm]?ts$/u.test(target) || packageDirectory(dirname(target)) !== directory) return [];
		return [target];
	});
}
function packageSources$1(testFilename, imports) {
	const filename = canonicalPath(testFilename);
	const directory = packageDirectory(dirname(filename));
	return localModules(filename, directory, imports).filter((target) => !companion.test(target) && !relative(directory, target).split(sep).slice(0, -1).some((part) => testDirectories$2.has(part)));
}
function testOwner(testFilename, imports) {
	const filename = canonicalPath(testFilename);
	const directory = packageDirectory(dirname(filename));
	const source = join(directory, "src");
	const visited = /* @__PURE__ */ new Set([filename]);
	const local = /* @__PURE__ */ new Set();
	const invalidCompanions = /* @__PURE__ */ new Set();
	const inferredOwners = /* @__PURE__ */ new Set();
	const ambiguousOwners = /* @__PURE__ */ new Set();
	function resolve(importer, specifiers) {
		return localModules(importer, directory, specifiers);
	}
	function isCompanion(target) {
		return companion.test(target) || relative(source, target).split(sep).slice(0, -1).some((part) => testDirectories$2.has(part));
	}
	function addSubject(target) {
		if (![
			"index",
			"app",
			"worker"
		].some((entry) => dirname(target) === source && basename(target, extname(target)) === entry)) local.add(dirname(target));
	}
	function collectCompanion(target, owner) {
		if (visited.has(target)) return;
		visited.add(target);
		const nested = fileImports(target);
		if (nested === void 0) {
			invalidCompanions.add(target);
			return;
		}
		for (const imported of resolve(target, nested)) {
			if (isCompanion(imported)) {
				if (companionDirectory(imported, source) === owner) collectCompanion(imported, owner);
				else ambiguousOwners.add(owner);
			} else if (dirname(imported) === owner) inferredOwners.add(owner);
			else ambiguousOwners.add(owner);
			if (!isCompanion(imported) && isOwnedTest(filename, dirname(imported))) addSubject(imported);
		}
	}
	const resolved = resolve(filename, imports);
	const companions = resolved.filter((target) => target.startsWith(`${source}${sep}`) && isCompanion(target));
	const packageHarness = resolved.some((target) => !target.startsWith(`${source}${sep}`) && isCompanion(target));
	const ownedCompanions = companions.filter((target) => isOwnedTest(filename, companionDirectory(target, source)));
	for (const target of resolved.filter((candidate) => candidate.startsWith(`${source}${sep}`) && !isCompanion(candidate))) addSubject(target);
	for (const target of ownedCompanions.length > 0 ? ownedCompanions : companions) collectCompanion(target, companionDirectory(target, source));
	if (invalidCompanions.size > 0) return;
	for (const owner of inferredOwners) if (isOwnedTest(filename, owner) || !ambiguousOwners.has(owner) && !packageHarness) local.add(owner);
	const owned = [...local].find((owner) => isOwnedTest(filename, owner));
	if (owned !== void 0) return owned;
	const [first] = local;
	if (first === void 0) return;
	let owner = first;
	for (const target of local) while (target !== owner && !target.startsWith(`${owner}${sep}`)) owner = dirname(owner);
	return owner !== source && local.has(owner) ? owner : void 0;
}
function isOwnedTest(filename, owner) {
	const location = relative(owner, dirname(canonicalPath(filename))).split(sep);
	return location[0] === "" || testDirectories$2.has(location[0] ?? "");
}
// src/layout/test-dir-only-cross-functional.ts
const crossFunctionalOptions = z.tuple([z.looseObject({ crossFunctional: z.array(z.string()).optional() })]).or(z.tuple([]));
const directoryNames = /* @__PURE__ */ new Set([
	"test",
	"tests",
	"__tests__"
]);
const testName = /\.(?:test|spec|e2e)\.[cm]?[jt]sx?$/u;
const endToEndName = /\.e2e\.|playwright/u;
const integrationName = /\.(?:integration|sql|contract)\./u;
const crossFunctionalSource = [
	/["']@playwright\/test["']/u,
	/exports\.default\.(?:fetch|queue|scheduled)/u,
	/\bSELF\.(?:fetch|queue|scheduled)/u,
	/import\s*\{[^}]*\bexports\b[^}]*\}\s*from\s*["']cloudflare:workers["']/u
];
const unitTests = /* @__PURE__ */ new Map();
function testDirectory(filename) {
	const root = packageDirectory(dirname(filename));
	const parts = relative(root, filename).split(sep);
	const index = parts.findIndex((part, position) => position < parts.length - 1 && directoryNames.has(part));
	return index === -1 ? void 0 : join(root, ...parts.slice(0, index + 1));
}
function isCrossFunctional(filename, extra, text) {
	const name = basename(filename);
	const parts = relative(packageDirectory(dirname(filename)), filename).split(sep);
	return parts.includes("e2e") || parts.includes("integration") || endToEndName.test(name) || integrationName.test(name) || /["']cloudflare:test["']/u.test(text) && /\bSELF\b/u.test(text) || [...crossFunctionalSource, ...extra].some((pattern) => pattern.test(text));
}
function isUnitTest(filename, extra, source) {
	const known = source === void 0 ? unitTests.get(filename) : void 0;
	if (known !== void 0) return known;
	const text = source ?? readFileSync(filename, "utf8");
	const imports = isCrossFunctional(filename, extra, text) ? void 0 : fileImports(filename, text);
	const unit = imports !== void 0 && packageSources$1(filename, imports).length > 0;
	if (source === void 0) unitTests.set(filename, unit);
	return unit;
}
const testDirOnlyCrossFunctional = defineRule({
	meta: {
		type: "suggestion",
		schema: [{
			type: "object",
			properties: {
				...allowlistProperties,
				crossFunctional: {
					type: "array",
					items: { type: "string" }
				}
			},
			additionalProperties: false
		}],
		docs: { description: "Keep test directories for cross-functional suites: end-to-end, integration, Worker runtime and black-box tests." },
		messages: {
			unit: "This test imports its package's source from {{directory}}. Move it beside the module it tests, or to the nearest folder that holds everything it tests; test directories hold only end-to-end, integration, Worker runtime and black-box suites.",
			grown: "{{directory}} holds {{count}} unit tests; its test-dir-only-cross-functional allowlist entry permits {{allowed}}. Colocate the new tests instead of raising the entry.",
			stale: "{{directory}} now holds {{count}} unit tests; lower its test-dir-only-cross-functional allowlist entry from {{allowed}} to {{count}}.",
			resolved: "{{directory}} holds no unit tests; remove its test-dir-only-cross-functional allowlist entry."
		}
	},
	create(context) {
		const [options] = crossFunctionalOptions.parse(context.options);
		const extra = (options?.crossFunctional ?? []).map((pattern) => new RegExp(pattern, "u"));
		return { Program(program) {
			const filename = context.physicalFilename;
			if (!testName.test(basename(filename))) return;
			const directory = testDirectory(filename);
			if (directory === void 0) return;
			const [entry, allowed] = allowances(context).find(([candidate]) => isEntryFor(context.cwd, directory, candidate)) ?? [];
			if (allowed === void 0) {
				if (isUnitTest(filename, extra, context.sourceCode.text)) context.report({
					node: program,
					messageId: "unit",
					data: { directory: relative(context.cwd, directory) }
				});
				return;
			}
			const tests = directoryEntries(directory, true).filter((file) => file.isFile() && testName.test(file.name)).map((file) => join(file.parentPath, file.name)).filter((file) => !file.split(sep).includes("node_modules")).toSorted();
			if (tests[0] !== filename) return;
			const count = tests.filter((test) => isUnitTest(test, extra)).length;
			const data = {
				directory: entry,
				count: String(count),
				allowed: String(allowed)
			};
			if (count > allowed) context.report({
				node: program,
				messageId: "grown",
				data
			});
			else if (count === 0) context.report({
				node: program,
				messageId: "resolved",
				data
			});
			else if (count < allowed) context.report({
				node: program,
				messageId: "stale",
				data
			});
		} };
	}
});
// src/rules/colocated-tests.ts
const colocatedTests = defineRule({
	meta: {
		type: "suggestion",
		schema: [],
		docs: { description: "Keep module tests beside their implementation or in its local test/ directory." },
		messages: { detached: "This test has an implementation owner in {{owner}}. Move it beside that implementation or into its local test/ directory, including any test-specific fixtures and snapshots." }
	},
	create(context) {
		const filename = context.physicalFilename;
		const imports = [];
		if (!/\.test\.[cm]?[jt]sx?$/u.test(filename)) return {};
		return {
			ImportDeclaration(node) {
				if (!(node.importKind === "type" || node.specifiers.length > 0 && node.specifiers.every((specifier) => specifier.type === "ImportSpecifier" && specifier.importKind === "type"))) imports.push({
					specifier: node.source.value,
					mode: "import"
				});
			},
			ImportExpression(node) {
				if (node.source.type === "Literal") {
					const parsed = z.string().safeParse(node.source.value);
					if (parsed.success) imports.push({
						specifier: parsed.data,
						mode: "import"
					});
				}
			},
			CallExpression(node) {
				if (node.callee.type !== "Identifier" || node.callee.name !== "require" || node.arguments.length !== 1 || node.arguments[0]?.type !== "Literal") return;
				for (let scope = context.sourceCode.getScope(node); scope; scope = scope.upper) if ((scope.set.get("require")?.defs.length ?? 0) > 0) return;
				const parsed = z.string().safeParse(node.arguments[0].value);
				if (parsed.success) imports.push({
					specifier: parsed.data,
					mode: "require"
				});
			},
			TSImportEqualsDeclaration(node) {
				if (node.importKind !== "type" && node.moduleReference.type === "TSExternalModuleReference") imports.push({
					specifier: node.moduleReference.expression.value,
					mode: "require"
				});
			},
			"Program:exit"(node) {
				const owner = testOwner(filename, imports);
				if (owner !== void 0 && !isOwnedTest(filename, owner)) context.report({
					node,
					messageId: "detached",
					data: { owner: relative(context.cwd, owner) }
				});
			}
		};
	}
});
// src/lib/worker-main.ts
const configNames = [
	"wrangler.jsonc",
	"wrangler.json",
	"wrangler.toml"
];
const classBindings = z.array(z.object({ class_name: z.string().optional() })).optional();
const bindingSchema = z.object({
	name: z.string().optional(),
	durable_objects: z.object({ bindings: classBindings }).optional(),
	workflows: classBindings,
	migrations: z.array(z.object({
		new_classes: z.array(z.string()).optional(),
		new_sqlite_classes: z.array(z.string()).optional(),
		renamed_classes: z.array(z.object({ to: z.string().optional() })).optional()
	})).optional(),
	services: z.array(z.object({
		service: z.string().optional(),
		entrypoint: z.string().optional()
	})).optional()
});
const wranglerSchema = bindingSchema.extend({
	main: z.string().optional(),
	env: z.record(z.string(), bindingSchema).optional()
});
const nearest = /* @__PURE__ */ new Map();
function boundNames(bindings, self) {
	const migrations = bindings.migrations ?? [];
	return [
		(bindings.durable_objects?.bindings ?? []).map(({ class_name: name }) => name),
		(bindings.workflows ?? []).map(({ class_name: name }) => name),
		migrations.flatMap(({ new_classes: names = [] }) => names),
		migrations.flatMap(({ new_sqlite_classes: names = [] }) => names),
		migrations.flatMap(({ renamed_classes: renames = [] }) => renames.map(({ to }) => to)),
		(bindings.services ?? []).filter(({ service }) => self !== void 0 && service === self).map(({ entrypoint }) => entrypoint)
	].flat().filter((name) => name !== void 0);
}
function readConfig(path) {
	if (path.endsWith(".toml")) return;
	const config = wranglerSchema.safeParse(parse$1(readFileSync(path, "utf8"), [], { allowTrailingComma: true }));
	if (!config.success || config.data.main === void 0) return;
	const { main, name, env = {} } = config.data;
	return {
		main: resolve(dirname(path), main),
		names: /* @__PURE__ */ new Set([...boundNames(config.data, name), ...Object.entries(env).flatMap(([environment, bindings]) => boundNames(bindings, bindings.name ?? (name === void 0 ? void 0 : `${name}-${environment}`)))])
	};
}
function nearestWorkerMain(start) {
	const visited = [];
	let found;
	for (let directory = start;; directory = dirname(directory)) {
		if (nearest.has(directory)) {
			found = nearest.get(directory);
			break;
		}
		visited.push(directory);
		const config = configNames.map((name) => join(directory, name)).find((path) => existsSync(path));
		if (config) {
			found = readConfig(config);
			break;
		}
		if (existsSync(join(directory, "package.json")) || dirname(directory) === directory) break;
	}
	for (const directory of visited) nearest.set(directory, found);
	return found;
}
function workerBoundExports(filename) {
	const absolute = resolve(filename);
	const worker = nearestWorkerMain(dirname(absolute));
	return worker?.main === absolute ? worker.names : /* @__PURE__ */ new Set();
}
// src/rules/max-exports-per-module.ts
function exportedName(node) {
	return node.type === "Identifier" ? node.name : node.value;
}
function declarationNames(node) {
	const { declaration } = node;
	if (declaration?.type === "VariableDeclaration") return declaration.declarations.map(({ id }) => id.type === "Identifier" ? id.name : void 0);
	if (declaration?.type === "ClassDeclaration") return [declaration.id?.name];
	if (declaration) return [void 0];
	return node.specifiers.map(({ exported, exportKind }) => exportKind === "type" || node.exportKind === "type" ? void 0 : exportedName(exported));
}
const maxExportsPerModule = defineRule({
	meta: {
		type: "suggestion",
		schema: sizeSchema,
		docs: { description: "Limit the number of names a module exports (tests and generated files excluded). A Cloudflare Worker's wrangler main does not count the classes and entrypoints its wrangler config binds." },
		messages: {
			many: "This module exports {{count}} names (limit {{max}}). Split it by responsibility.",
			grown: "This module now exports {{count}} names; its allowlist entry {{path}} permits {{allowed}}. Split the module instead of raising the entry.",
			stale: "This module exports {{count}} names, within the {{max}} limit; remove its max-exports-per-module allowlist entry {{path}}."
		}
	},
	create(context) {
		const names = [];
		return {
			ExportNamedDeclaration(node) {
				names.push(...declarationNames(node));
			},
			ExportDefaultDeclaration() {
				names.push(void 0);
			},
			ExportAllDeclaration() {
				names.push(void 0);
			},
			"Program:exit"(program) {
				const filename = context.physicalFilename;
				if (!isSourceFile(filename) || isTestFile(filename) || isGeneratedSource(filename, context.sourceCode.text)) return;
				const policy = sizePolicy(context, 6, "file");
				const bound = names.length > policy.max || policy.allowed !== void 0 ? workerBoundExports(filename) : /* @__PURE__ */ new Set();
				const count = names.filter((name) => name === void 0 || !bound.has(name)).length;
				const data = {
					count: String(count),
					max: String(policy.max),
					path: String(policy.path),
					allowed: String(policy.allowed)
				};
				if (policy.allowed === void 0) {
					if (count > policy.max) context.report({
						node: program,
						messageId: "many",
						data
					});
					return;
				}
				if (count > policy.allowed) context.report({
					node: program,
					messageId: "grown",
					data
				});
				else if (count <= policy.max) context.report({
					node: program,
					messageId: "stale",
					data
				});
			}
		};
	}
});
// src/rules/max-file-lines.ts
const maxFileLines = defineRule({
	meta: {
		type: "suggestion",
		schema: sizeSchema,
		docs: { description: "Limit the length of a source file (tests and generated files excluded)." },
		messages: {
			long: "This file has {{count}} lines (limit {{max}}). Split it by responsibility.",
			grown: "This file grew to {{count}} lines; its allowlist entry {{path}} permits {{allowed}}. Split the file instead of raising the entry.",
			stale: "This file has {{count}} lines, within the {{max}} limit; remove its max-file-lines allowlist entry {{path}}."
		}
	},
	create(context) {
		return { Program(program) {
			const filename = context.physicalFilename;
			const { text } = context.sourceCode;
			if (!isSourceFile(filename) || isTestFile(filename) || isGeneratedSource(filename, text)) return;
			const count = text.endsWith("\n") ? text.split("\n").length - 1 : text.split("\n").length;
			const policy = sizePolicy(context, 500, "file");
			const data = {
				count: String(count),
				max: String(policy.max),
				path: String(policy.path),
				allowed: String(policy.allowed)
			};
			if (policy.allowed === void 0) {
				if (count > policy.max) context.report({
					node: program,
					messageId: "long",
					data
				});
				return;
			}
			if (count > policy.allowed) context.report({
				node: program,
				messageId: "grown",
				data
			});
			else if (count <= policy.max) context.report({
				node: program,
				messageId: "stale",
				data
			});
		} };
	}
});
// src/rules/max-files-per-directory.ts
const maxFilesPerDirectory = defineRule({
	meta: {
		type: "suggestion",
		schema: sizeSchema,
		docs: { description: "Limit the source files that sit directly in one directory (tests and generated files excluded)." },
		messages: {
			many: "{{directory}} holds {{count}} source files directly (limit {{max}}). Group them into subdirectories by responsibility.",
			grown: "{{directory}} grew to {{count}} source files; its allowlist entry permits {{allowed}}. Split the directory instead of raising the entry.",
			stale: "{{directory}} now holds {{count}} source files; lower its max-files-per-directory entry from {{allowed}} to {{count}}, or remove it at or below {{max}}."
		}
	},
	create(context) {
		return { Program(program) {
			const filename = context.physicalFilename;
			if (!isCountedSource(filename)) return;
			const directory = dirname(filename);
			const siblings = directoryEntries(directory).filter((entry) => entry.isFile() && isCountedSource(entry.name) && !isTestFile(entry.name) && !isGeneratedPath(entry.name)).map((entry) => entry.name).toSorted();
			if (siblings[0] !== basename(filename)) return;
			const count = siblings.length;
			const policy = sizePolicy(context, 20, "directory");
			const data = {
				directory: policy.path ?? directory,
				count: String(count),
				max: String(policy.max),
				allowed: String(policy.allowed)
			};
			if (policy.allowed === void 0) {
				if (count > policy.max) context.report({
					node: program,
					messageId: "many",
					data
				});
				return;
			}
			if (count > policy.allowed) context.report({
				node: program,
				messageId: "grown",
				data
			});
			else if (count < policy.allowed) context.report({
				node: program,
				messageId: "stale",
				data
			});
		} };
	}
});
// src/rules/no-clipboard-read-text.ts
const browserTest$2 = /\.browser\.test\.[cm]?[jt]sx?$/u;
function propertyName$3(node) {
	if (!node.computed && node.property.type === "Identifier") return node.property.name;
	if (node.property.type !== "Literal") return;
	const parsed = z.string().safeParse(node.property.value);
	return parsed.success ? parsed.data : void 0;
}
function isNavigator(node) {
	if (node.type === "Identifier") return node.name === "navigator";
	return node.type === "MemberExpression" && node.object.type === "Identifier" && (node.object.name === "globalThis" || node.object.name === "window") && propertyName$3(node) === "navigator";
}
function isClipboardRead(node) {
	return propertyName$3(node) === "readText" && node.object.type === "MemberExpression" && propertyName$3(node.object) === "clipboard" && isNavigator(node.object.object);
}
const noClipboardReadText = defineRule({
	meta: {
		type: "problem",
		schema: [],
		docs: { description: "Disallow navigator.clipboard.readText() in browser-mode test files, which share one Chromium clipboard across parallel iframes." },
		messages: { read: "navigator.clipboard.readText() reads the Chromium context's clipboard, which every parallel browser test file in this project shares, so a sibling file's copy between the write and this read wins. Assert the copy through the vi.spyOn(navigator.clipboard, 'writeText') call and its resolved result instead." }
	},
	create(context) {
		if (!browserTest$2.test(context.physicalFilename)) return {};
		return { MemberExpression(node) {
			if (isClipboardRead(node)) context.report({
				node,
				messageId: "read"
			});
		} };
	}
});
// src/rules/no-cold-import-in-test.ts
const warmers = /* @__PURE__ */ new Set(["describe", "suite"]);
const warmHooks = /* @__PURE__ */ new Set(["beforeAll"]);
const hooks$1 = /* @__PURE__ */ new Set([
	"beforeEach",
	"afterEach",
	"afterAll",
	"onTestFinished",
	"onTestFailed",
	"aroundEach",
	"extend"
]);
function callRoot$2(node) {
	let current = node;
	while (true) if (current.type === "CallExpression") current = current.callee;
	else if (current.type === "MemberExpression") current = current.object;
	else if (current.type === "TaggedTemplateExpression") current = current.tag;
	else return current.type === "Identifier" ? current.name : void 0;
}
function calleeMember(node) {
	return node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier" ? node.property.name : void 0;
}
function functionName$2(node) {
	if (node.type === "FunctionDeclaration") return node.id?.name;
	const { parent } = node;
	return parent.type === "VariableDeclarator" && parent.id.type === "Identifier" ? parent.id.name : void 0;
}
function ownerOf(node) {
	const call = node.parent;
	if (call.type === "CallExpression" && call.arguments.includes(node)) {
		const root = callRoot$2(call.callee) ?? "";
		const member = calleeMember(call.callee) ?? "";
		if (hooks$1.has(root) || hooks$1.has(member)) return "hook";
		if (warmHooks.has(root) || warmHooks.has(member)) return "warmHook";
		if (warmers.has(root)) return "warm";
		if (root === "test" || root === "it") return "test";
	}
	const helper = functionName$2(node);
	return helper === void 0 ? void 0 : { helper };
}
function moduleKey(specifier) {
	return specifier.replace(/\.[cm]?[jt]sx?$/u, "");
}
function specifierOf(source) {
	if (source.type === "Literal") return source.value;
	return source.type === "TemplateLiteral" && source.expressions.length === 0 ? source.quasis[0]?.value.cooked : void 0;
}
function importedKey(node) {
	const specifier = z.string().safeParse(specifierOf(node.source));
	return specifier.success ? moduleKey(specifier.data) : void 0;
}
function reachable(roots, calls) {
	const seen = /* @__PURE__ */ new Set();
	const queue = [...roots];
	for (let name = queue.pop(); name !== void 0; name = queue.pop()) if (!seen.has(name)) {
		seen.add(name);
		queue.push(...calls.get(name) ?? []);
	}
	return seen;
}
const noColdImportInTest = defineRule({
	meta: {
		type: "problem",
		schema: allowlistSchema,
		docs: { description: "Keep the first, cold dynamic import of a module outside test assertion budgets." },
		messages: {
			cold: "Only a test reaches this dynamic import, so the 5 s test budget measures a cold module load instead of the assertion and fails under CI load. Import the same specifier once at module scope or in describe; vi.resetModules() re-imports in tests then only re-evaluate it.",
			coldHook: "This dynamic import runs inside a hook, so a cold module load competes with the hook's own timeout instead of the assertion it sets up for. Import the same specifier once at module scope or in describe; vi.resetModules() re-imports in tests then only re-evaluate it.",
			stale: "This file now has {{count}} cold imports in tests; lower its no-cold-import-in-test allowlist entry for {{path}} to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		const stack = [];
		const warm = /* @__PURE__ */ new Set();
		const inTests = [];
		const inHooks = [];
		const inHelpers = /* @__PURE__ */ new Map();
		const calls = /* @__PURE__ */ new Map();
		const fromTests = /* @__PURE__ */ new Set();
		const fromWarm = /* @__PURE__ */ new Set();
		function owner() {
			return stack.findLast((entry) => entry !== void 0) ?? "warm";
		}
		function enter(node) {
			stack.push(ownerOf(node));
		}
		function exit() {
			stack.pop();
		}
		return {
			FunctionDeclaration: enter,
			FunctionExpression: enter,
			ArrowFunctionExpression: enter,
			"FunctionDeclaration:exit": exit,
			"FunctionExpression:exit": exit,
			"ArrowFunctionExpression:exit": exit,
			ImportDeclaration(node) {
				if (!(node.importKind === "type" || node.specifiers.length > 0 && node.specifiers.every((specifier) => specifier.type === "ImportSpecifier" && specifier.importKind === "type"))) warm.add(moduleKey(node.source.value));
			},
			ImportExpression(node) {
				const key = importedKey(node);
				const current = owner();
				if (key === void 0) return;
				if (current === "hook" || current === "warmHook") inHooks.push({
					node,
					key
				});
				else if (current === "warm") warm.add(key);
				else if (current === "test") inTests.push({
					node,
					key
				});
				else inHelpers.set(current.helper, [...inHelpers.get(current.helper) ?? [], {
					node,
					key
				}]);
			},
			CallExpression(node) {
				const current = owner();
				if (node.callee.type !== "Identifier" || current === "hook") return;
				const { name } = node.callee;
				if (current === "warm" || current === "warmHook") fromWarm.add(name);
				else if (current === "test") fromTests.add(name);
				else calls.set(current.helper, /* @__PURE__ */ new Set([...calls.get(current.helper) ?? [], name]));
			},
			"Program:exit"(program) {
				for (const helper of reachable(fromWarm, calls)) for (const { key } of inHelpers.get(helper) ?? []) warm.add(key);
				const hookReports = [];
				for (const { key, node } of inHooks) if (!warm.has(key)) {
					hookReports.push(node);
					warm.add(key);
				}
				const loads = [...inTests, ...[...reachable(fromTests, calls)].flatMap((helper) => inHelpers.get(helper) ?? [])];
				const hookNodes = new Set(hookReports);
				reportAllowed(context, program, [...hookReports, ...loads.flatMap(({ key, node }) => warm.has(key) ? [] : [node])], "cold", void 0, (node) => hookNodes.has(node) ? "coldHook" : "cold");
			}
		};
	}
});
// src/rules/no-cold-start-in-test.ts
const coldStartOptions = z.tuple([z.looseObject({ harnessModules: z.array(z.string()).optional() })]).or(z.tuple([]));
const processes = /* @__PURE__ */ new Set([
	"spawn",
	"spawnSync",
	"exec",
	"execSync",
	"execFile",
	"execFileSync",
	"fork"
]);
const hooks = /* @__PURE__ */ new Set([
	"beforeAll",
	"beforeEach",
	"afterAll",
	"afterEach",
	"onTestFinished",
	"extend"
]);
const harnessRestarts = /* @__PURE__ */ new Set([
	"listen",
	"update",
	"reset"
]);
const rootName$1 = (node) => {
	if (node.type === "CallExpression") return rootName$1(node.callee);
	if (node.type === "MemberExpression") return rootName$1(node.object);
	if (node.type === "TaggedTemplateExpression") return rootName$1(node.tag);
	return node.type === "Identifier" ? node.name : void 0;
};
function inTest(node) {
	for (let current = node.parent; current; current = current.parent) {
		if (current.type !== "ArrowFunctionExpression" && current.type !== "FunctionExpression") continue;
		const call = current.parent;
		if (call.type !== "CallExpression") continue;
		const name = rootName$1(call.callee);
		const member = call.callee.type === "MemberExpression" && call.callee.property.type === "Identifier" ? call.callee.property.name : void 0;
		if (hooks.has(name ?? "") || hooks.has(member ?? "")) return false;
		if (name === "test" || name === "it") return true;
	}
	return false;
}
function imported$1(source, node) {
	if (node.type !== "Identifier") return null;
	for (let scope = source.getScope(node); scope; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (!variable) continue;
		for (const { node: definition, parent } of variable.defs) {
			if (parent?.type !== "ImportDeclaration") continue;
			if (definition.type === "ImportSpecifier") return {
				module: parent.source.value,
				name: definition.imported.type === "Identifier" ? definition.imported.name : definition.imported.value
			};
			return {
				module: parent.source.value,
				name: "*"
			};
		}
		return null;
	}
	return null;
}
function initializer(source, node) {
	if (node.type !== "Identifier") return null;
	for (let scope = source.getScope(node); scope; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (!variable) continue;
		const [definition] = variable.defs;
		return definition?.node.type === "VariableDeclarator" ? definition.node.init : null;
	}
	return null;
}
function promisified(source, node, harness) {
	if (node?.type !== "CallExpression") return false;
	const [target] = node.arguments;
	if (!target || target.type === "SpreadElement") return false;
	const { callee } = node;
	const binding = callee.type === "MemberExpression" ? imported$1(source, callee.object) : imported$1(source, callee);
	const name = callee.type === "MemberExpression" && callee.property.type === "Identifier" ? callee.property.name : binding?.name;
	return /^(?:node:)?util$/u.test(binding?.module ?? "") && name === "promisify" && coldStart(source, target, harness);
}
function testHarness(source, node, harness) {
	if (node?.type !== "CallExpression") return false;
	const binding = imported$1(source, node.callee);
	return binding?.name === "createTestHarness" && (binding.module === "wrangler" || harness.includes(binding.module));
}
const coldStart = (source, callee, harness) => {
	if (callee.type === "CallExpression") return promisified(source, callee, harness);
	if (callee.type === "Identifier") {
		const binding = imported$1(source, callee);
		if (!binding) return promisified(source, initializer(source, callee), harness);
		if (/^(?:node:)?child_process$/u.test(binding.module)) return processes.has(binding.name);
		if (binding.module === "execa") return [
			"execa",
			"execaSync",
			"$",
			"*"
		].includes(binding.name);
		if (binding.module === "vitest/node") return ["createVitest", "startVitest"].includes(binding.name);
		if (binding.module === "miniflare") return binding.name === "Miniflare";
		if (binding.module === "wrangler") return ["unstable_dev", "unstable_startWorker"].includes(binding.name);
		return binding.name === "generateProject";
	}
	if (callee.type !== "MemberExpression" || callee.computed || callee.property.type !== "Identifier") return false;
	const { name } = callee.property;
	if (callee.object.type !== "Identifier") return false;
	const receiver = callee.object.name;
	if (receiver === "Bun") return name === "spawn" || name === "spawnSync";
	if (name === "start" && receiver.endsWith("Container")) return true;
	if (harnessRestarts.has(name) && testHarness(source, initializer(source, callee.object), harness)) return true;
	const binding = imported$1(source, callee.object);
	if (!binding) return false;
	if (/^(?:node:)?child_process$/u.test(binding.module)) return processes.has(name);
	if ([
		"playwright",
		"@playwright/test",
		"playwright-core"
	].includes(binding.module)) return name === "launch" && [
		"chromium",
		"firefox",
		"webkit"
	].includes(binding.name);
	if (binding.module === "vitest/node") return name === "createVitest" || name === "startVitest";
	if (binding.module === "wrangler") return name === "unstable_dev" || name === "unstable_startWorker";
	return false;
};
function functionName$1(node) {
	if (node.type === "FunctionDeclaration") return node.id?.name;
	const { parent } = node;
	return parent.type === "VariableDeclarator" && parent.id.type === "Identifier" ? parent.id.name : void 0;
}
const noColdStartInTest = defineRule({
	meta: {
		type: "problem",
		schema: [{
			type: "object",
			properties: {
				...allowlistProperties,
				harnessModules: {
					type: "array",
					items: { type: "string" }
				}
			},
			additionalProperties: false
		}],
		docs: { description: "Keep process and runtime cold starts outside test assertion budgets." },
		messages: {
			cold: "Starting a process or runtime inside a test body makes the 5 s test budget measure a cold start instead of the assertion, and fails under CI load. Start it once in beforeAll (or a shared fixture) and keep only the assertion in the test.",
			stale: "This file now has {{count}} cold starts; lower its no-cold-start-in-test allowlist entry for {{path}} to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		const [options] = coldStartOptions.parse(context.options);
		const harness = options?.harnessModules ?? [];
		const violations = [];
		const helpers = /* @__PURE__ */ new Map();
		const stack = [];
		const candidates = [];
		function enclosingHelper() {
			return stack.findLast((name) => name !== void 0);
		}
		function enter(node) {
			const name = functionName$1(node);
			stack.push(name);
			if (name !== void 0 && !helpers.has(name)) helpers.set(name, {
				cold: false,
				calls: /* @__PURE__ */ new Set()
			});
		}
		function exit() {
			stack.pop();
		}
		function inspect(node, callee) {
			const helper = enclosingHelper();
			if (coldStart(context.sourceCode, callee, harness)) {
				if (inTest(node)) violations.push(node);
				if (helper !== void 0) {
					const entry = helpers.get(helper);
					if (entry) entry.cold = true;
				}
				return;
			}
			if (callee.type !== "Identifier") return;
			if (helper !== void 0) helpers.get(helper)?.calls.add(callee.name);
			if (inTest(node)) candidates.push({
				node,
				name: callee.name
			});
		}
		return {
			FunctionDeclaration: enter,
			FunctionExpression: enter,
			ArrowFunctionExpression: enter,
			"FunctionDeclaration:exit": exit,
			"FunctionExpression:exit": exit,
			"ArrowFunctionExpression:exit": exit,
			CallExpression(node) {
				inspect(node, node.callee);
			},
			NewExpression(node) {
				inspect(node, node.callee);
			},
			TaggedTemplateExpression(node) {
				if (inTest(node) && coldStart(context.sourceCode, node.tag, harness)) violations.push(node);
			},
			"Program:exit"(program) {
				let changed = true;
				while (changed) {
					changed = false;
					for (const entry of helpers.values()) if (!entry.cold && [...entry.calls].some((name) => helpers.get(name)?.cold)) {
						entry.cold = true;
						changed = true;
					}
				}
				for (const { node, name } of candidates) if (helpers.get(name)?.cold) violations.push(node);
				reportAllowed(context, program, violations.toSorted((a, b) => a.range[0] - b.range[0]), "cold");
			}
		};
	}
});
// src/rules/no-comments.ts
const directives = [
	/^(?:eslint|oxlint)-(?:disable|enable)(?:-next-line|-line)?(?:\s|$)/u,
	/^@ts-(?:expect-error|ignore|nocheck|check)(?:\s|$)/u,
	/^(?:prettier|oxfmt)-ignore(?:-start|-end)?(?:\s|$)/u,
	/^(?:c8|v8|istanbul)\s+ignore\b/u,
	/^(?:@|#)__(?:PURE|NO_SIDE_EFFECTS|INLINE|NOINLINE)__$/u,
	/^@vite-ignore$/u,
	/^@(?:vitest|jest)-environment(?:-options)?\s+\S/u,
	/^@boundaries-ignore(?:\s|$)/u,
	/^webpack(?:ChunkName|Mode|Prefetch|Preload|Ignore|Include|Exclude|Exports|FetchPriority):/u,
	/^(?:@jsx|@jsxFrag|@jsxImportSource|@jsxRuntime)\s+\S/u,
	/^\/\s*<(?:reference|amd-module|amd-dependency)\s/u,
	/^#\s*source(?:Mapping)?URL=/u,
	/^nosemgrep(?:\s|:|$)/u,
	/^(?:SPDX-License-Identifier:|@license\b)/mu
];
function isDirective(comment) {
	const value = comment.value.replace(/^!/u, "").replaceAll(/^\s*\*\s?/gmu, "").trim();
	return comment.type === "Shebang" || directives.some((pattern) => pattern.test(value));
}
function isAllowed(comment, prefixes) {
	const value = comment.value.trimStart();
	return comment.type === "Line" && comment.loc.start.line === comment.loc.end.line && prefixes.some((prefix) => value.startsWith(`${prefix}:`) && value.slice(prefix.length + 1).trim() !== "");
}
const noCommentsOptions = z.tuple([z.object({
	publicApi: z.array(z.string()).optional(),
	allow: z.array(z.string().min(1)).optional()
})]).or(z.tuple([]));
const noComments = defineRule({
	meta: {
		type: "suggestion",
		schema: [{
			type: "object",
			properties: {
				publicApi: {
					type: "array",
					items: { type: "string" }
				},
				allow: {
					type: "array",
					items: {
						type: "string",
						minLength: 1
					}
				}
			},
			additionalProperties: false
		}],
		docs: { description: "Allow only functional directives, single-line comments with an allowed prefix such as WARNING:, and exported public API TSDoc." },
		messages: { forbidden: "Remove this comment; express meaning in code and rationale in the PR. Keep functional directives, single-line WARNING: comments for dangerous recurring footguns, or TSDoc on exported public API symbols." }
	},
	create(context) {
		const source = context.sourceCode;
		const [options] = noCommentsOptions.parse(context.options);
		const filename = context.physicalFilename.replaceAll("\\", "/");
		const prefixes = options?.allow ?? ["WARNING"];
		const publicFile = options?.publicApi === void 0 || options.publicApi.some((pattern) => new RegExp(pattern, "u").test(filename));
		const documented = /* @__PURE__ */ new Set();
		const declarations = /* @__PURE__ */ new Set();
		const members = [];
		const references = [];
		function document(node) {
			const comments = source.getCommentsBefore(node);
			let [start] = node.range;
			while (comments.length > 0) {
				const last = comments.at(-1);
				if (!last || !isDirective(last)) break;
				if (source.text.slice(last.range[1], start).trim() !== "") return;
				[start] = last.range;
				comments.pop();
			}
			const comment = comments.at(-1);
			if (comment?.type === "Block" && comment.value.startsWith("*") && !/@(?:internal|private)\b/u.test(comment.value) && source.text.slice(comment.range[1], start).trim() === "") documented.add(comment.range[0]);
		}
		function collectMember(node) {
			members.push(node);
		}
		function isExposed(node) {
			let ancestor = node;
			while (!declarations.has(ancestor)) {
				if (ancestor.type === "Program" || ancestor.type === "BlockStatement" || ancestor.type === "StaticBlock" || "accessibility" in ancestor && (ancestor.accessibility === "private" || ancestor.accessibility === "protected") || "key" in ancestor && ancestor.key.type === "PrivateIdentifier" || ancestor.parent.type === "ArrowFunctionExpression" && ancestor.parent.body === ancestor) return false;
				ancestor = ancestor.parent;
			}
			return true;
		}
		return {
			Property: collectMember,
			TSInterfaceDeclaration: collectMember,
			TSTypeAliasDeclaration: collectMember,
			TSPropertySignature: collectMember,
			TSMethodSignature: collectMember,
			TSCallSignatureDeclaration: collectMember,
			TSConstructSignatureDeclaration: collectMember,
			TSIndexSignature: collectMember,
			TSEnumMember: collectMember,
			MethodDefinition: collectMember,
			PropertyDefinition: collectMember,
			TSTypeReference(node) {
				references.push(node);
			},
			TSInterfaceHeritage(node) {
				references.push(node);
			},
			TSClassImplements(node) {
				references.push(node);
			},
			"Program:exit"(program) {
				if (publicFile) {
					const exportedNames = /* @__PURE__ */ new Set();
					const ambientFile = /\.d\.[cm]?ts$/u.test(context.physicalFilename) && program.body.every((node) => node.type !== "ImportDeclaration" && !node.type.startsWith("Export"));
					for (const node of program.body) {
						if (ambientFile || node.type === "TSModuleDeclaration" && node.declare) declarations.add(node);
						if (node.type === "ExportNamedDeclaration") {
							document(node);
							if (node.declaration) declarations.add(node.declaration);
							else if (node.source === null) {
								for (const specifier of node.specifiers) if (specifier.local.type === "Identifier") exportedNames.add(specifier.local.name);
							}
						} else if (node.type === "ExportDefaultDeclaration") {
							document(node);
							if (node.declaration.type === "Identifier") exportedNames.add(node.declaration.name);
							else declarations.add(node.declaration);
						} else if (node.type === "ExportAllDeclaration") document(node);
					}
					for (const node of program.body) if (source.getDeclaredVariables(node).some((variable) => exportedNames.has(variable.name))) declarations.add(node);
					let previousSize = -1;
					while (previousSize !== declarations.size) {
						previousSize = declarations.size;
						for (const reference of references) {
							const name = reference.type === "TSTypeReference" ? reference.typeName : reference.expression;
							if (name.type !== "Identifier" || !isExposed(reference)) continue;
							let scope = source.getScope(reference);
							while (scope) {
								const variable = scope.set.get(name.name);
								if (variable) {
									for (const definition of variable.defs) if (definition.node.type === "TSInterfaceDeclaration" || definition.node.type === "TSTypeAliasDeclaration") declarations.add(definition.node);
									break;
								}
								scope = scope.upper;
							}
						}
					}
					for (const node of declarations) document(node);
					for (const node of members) if (isExposed(node)) document(node);
				}
				for (const comment of source.getAllComments()) if (!isDirective(comment) && !isAllowed(comment, prefixes) && !documented.has(comment.range[0])) context.report({
					loc: comment.loc,
					messageId: "forbidden"
				});
			}
		};
	}
});
// src/lib/test-context.ts
function callRoot$1(node) {
	let current = node;
	while (true) if (current.type === "CallExpression") current = current.callee;
	else if (current.type === "MemberExpression") current = current.object;
	else if (current.type === "TaggedTemplateExpression") current = current.tag;
	else return current.type === "Identifier" ? current.name : void 0;
}
function callbackKind(node) {
	const call = node.parent;
	if (node.type !== "ArrowFunctionExpression" && node.type !== "FunctionExpression" || call?.type !== "CallExpression" || !call.arguments.includes(node)) return;
	return callRoot$1(call.callee);
}
function isTestCallback(node) {
	const kind = callbackKind(node);
	return kind === "test" || kind === "it";
}
function isTableCallback(node) {
	const kind = callbackKind(node);
	if (kind !== "test" && kind !== "it" && kind !== "describe") return false;
	let current = node.parent;
	while (current) if (current.type === "MemberExpression") {
		if (!current.computed && current.property.type === "Identifier" && (current.property.name === "each" || current.property.name === "for")) return true;
		current = current.object;
	} else if (current.type === "CallExpression") current = current.callee;
	else if (current.type === "TaggedTemplateExpression") current = current.tag;
	else return false;
	return false;
}
function isExpectRoot(node) {
	if (node.type !== "CallExpression") return false;
	const { callee } = node;
	return callee.type === "Identifier" && callee.name === "expect" || callee.type === "MemberExpression" && callee.object.type === "Identifier" && callee.object.name === "expect" && !callee.computed && callee.property.type === "Identifier" && [
		"element",
		"poll",
		"soft"
	].includes(callee.property.name);
}
function isExpectChain(node) {
	let current = node;
	while (true) {
		if (isExpectRoot(current)) return true;
		if (current.type === "CallExpression") current = current.callee;
		else if (current.type === "MemberExpression") current = current.object;
		else return false;
	}
}
// src/rules/no-conditional-expect.ts
function conditionalInTest(node) {
	let conditional = false;
	let child = node;
	for (let { parent } = child; parent; {parent} = parent) {
		if (isTestCallback(parent)) return conditional;
		if ((parent.type === "IfStatement" || parent.type === "ConditionalExpression") && parent.test !== child || parent.type === "SwitchStatement" && parent.discriminant !== child || parent.type === "LogicalExpression" && parent.right === child || parent.type === "CatchClause") conditional = true;
		child = parent;
	}
	return false;
}
const noConditionalExpect = defineRule({
	meta: {
		type: "problem",
		schema: allowlistSchema,
		docs: { description: "Disallow conditional assertions, including inside test fakes." },
		messages: {
			conditional: "An expect inside a branch of a fake passes silently when the branch never runs; record what the fake received and assert in the test body with expect.assertions(n).",
			stale: "This file now has {{count}} conditional expects; lower its no-conditional-expect allowlist entry for {{path}} in .oxlintrc.jsonc to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		const expects = [];
		return {
			CallExpression(node) {
				if (isExpectRoot(node) && conditionalInTest(node)) expects.push(node);
			},
			"Program:exit"(program) {
				reportAllowed(context, program, expects, "conditional");
			}
		};
	}
});
// src/rules/no-elapsed-time-bound.ts
const rootName = (node) => {
	if (node.type === "CallExpression") return rootName(node.callee);
	if (node.type === "MemberExpression") return rootName(node.object);
	if (node.type === "TaggedTemplateExpression") return rootName(node.tag);
	return node.type === "Identifier" ? node.name : void 0;
};
function member(node, property) {
	return node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier" && node.property.name === property;
}
function enclosingCallback(node, names) {
	for (let current = node.parent; current; current = current.parent) if ((current.type === "ArrowFunctionExpression" || current.type === "FunctionExpression") && current.parent.type === "CallExpression" && names.includes(rootName(current.parent.callee) ?? "")) return current;
	return null;
}
function clock(node) {
	return node.type === "CallExpression" && member(node.callee, "now") && node.callee.type === "MemberExpression" && node.callee.object.type === "Identifier" && ["Date", "performance"].includes(node.callee.object.name);
}
function subtraction(node) {
	return node?.type === "BinaryExpression" && node.operator === "-" && (clock(node.left) || clock(node.right));
}
function elapsed(source, node) {
	if (subtraction(node)) return true;
	if (node.type !== "Identifier") return false;
	const owner = enclosingCallback(node, ["test", "it"]);
	if (!owner) return false;
	for (let scope = source.getScope(node); scope; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (variable) return variable.defs.some(({ node: definition }) => definition.type === "VariableDeclarator" && enclosingCallback(definition, ["test", "it"]) === owner && subtraction(definition.init));
	}
	return false;
}
const noElapsedTimeBound = defineRule({
	meta: {
		type: "problem",
		schema: [],
		docs: { description: "Assert deadline ordering instead of elapsed wall-clock upper bounds." },
		messages: { elapsed: "An upper bound on elapsed wall-clock time measures how busy the CI host was, not whether the deadline fired. Assert the ordering that proves the deadline (the abort signal fired before the held response, the lock predicate resolved while the lock was held) instead of how long the whole call took." }
	},
	create(context) {
		if (!/\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(context.filename)) return {};
		const violations = [];
		const fakeTimers = /* @__PURE__ */ new Set();
		return {
			CallExpression(node) {
				if (member(node.callee, "useFakeTimers") && node.callee.type === "MemberExpression" && node.callee.object.type === "Identifier" && ["vi", "jest"].includes(node.callee.object.name)) fakeTimers.add(enclosingCallback(node, [
					"test",
					"it",
					"describe"
				]));
				const matcher = node.callee;
				if (matcher.type !== "MemberExpression" || matcher.computed || matcher.property.type !== "Identifier") return;
				let assertion = matcher.object;
				const negated = member(assertion, "not");
				if (negated && assertion.type === "MemberExpression") assertion = assertion.object;
				if (!(negated ? ["toBeGreaterThan", "toBeGreaterThanOrEqual"] : ["toBeLessThan", "toBeLessThanOrEqual"]).includes(matcher.property.name) || assertion.type !== "CallExpression" || assertion.callee.type !== "Identifier" || assertion.callee.name !== "expect") return;
				const [value] = assertion.arguments;
				if (value && elapsed(context.sourceCode, value)) violations.push(node);
			},
			"Program:exit"() {
				for (const node of violations) {
					let current = node.parent;
					let fake = fakeTimers.has(null);
					while (current.type !== "Program" && !fake) {
						fake = fakeTimers.has(current);
						current = current.parent;
					}
					if (!fake) context.report({
						node,
						messageId: "elapsed"
					});
				}
			}
		};
	}
});
// src/lib/ast-search.ts
function isNode(value) {
	return typeof value === "object" && value !== null && "type" in value && typeof value.type === "string";
}
function containsNode(root, predicate) {
	const pending = [root];
	while (pending.length > 0) {
		const node = pending.pop();
		if (!node) break;
		if (predicate(node)) return true;
		for (const [key, value] of Object.entries(node)) {
			if (key === "parent") continue;
			if (Array.isArray(value)) pending.push(...value.filter((item) => isNode(item)));
			else if (isNode(value)) pending.push(value);
		}
	}
	return false;
}
function enclosingStatement(node) {
	let current = node;
	while (current.parent) {
		const { parent } = current;
		if (parent.type === "BlockStatement" || parent.type === "Program") return {
			block: parent,
			statement: current
		};
		current = parent;
	}
	return null;
}
// src/rules/no-explicit-return-types.ts
const lazyCallees = /* @__PURE__ */ new Set(["suspend", "lazy"]);
function calleeName$1(node) {
	if (node.type === "Identifier") return node.name;
	if (node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier") return node.property.name;
}
function isSuspendedThunk(node) {
	if (node.params.length > 0) return false;
	const { parent } = node;
	if (parent.type !== "CallExpression" || !parent.arguments.some((argument) => argument === node)) return false;
	const name = calleeName$1(parent.callee);
	return name !== void 0 && lazyCallees.has(name);
}
function isValueReference(node) {
	const { parent } = node;
	if (parent === null) return false;
	if (parent.type === "MemberExpression" && !parent.computed && parent.property === node) return false;
	if (parent.type === "Property" && !parent.computed && !parent.shorthand && parent.key === node) return false;
	if ((parent.type === "MethodDefinition" || parent.type === "PropertyDefinition" || parent.type === "TSPropertySignature") && !parent.computed && parent.key === node) return false;
	if ((parent.type === "VariableDeclarator" || parent.type === "FunctionDeclaration" || parent.type === "FunctionExpression" || parent.type === "ClassDeclaration" || parent.type === "ClassExpression") && parent.id === node) return false;
	if (parent.type === "LabeledStatement" || parent.type === "BreakStatement" || parent.type === "ContinueStatement" || parent.type === "TSTypeReference") return false;
	return true;
}
function bindingNames(node) {
	const names = [];
	if (node.type !== "ArrowFunctionExpression" && node.id !== null) names.push(node.id.name);
	let current = node;
	while (current.parent.type === "CallExpression" && current.parent.arguments.some((argument) => argument === current)) current = current.parent;
	if (current.parent.type === "VariableDeclarator" && current.parent.init === current && current.parent.id.type === "Identifier") names.push(current.parent.id.name);
	return names;
}
function enclosingClassName(method) {
	const body = method.parent;
	if (body.type !== "ClassBody") return;
	const declaration = body.parent;
	if ((declaration.type === "ClassDeclaration" || declaration.type === "ClassExpression") && declaration.id !== null) return declaration.id.name;
}
function isSelfRecursive(node) {
	const { body } = node;
	if (body === null) return false;
	const names = bindingNames(node);
	if (names.length > 0 && containsNode(body, (candidate) => candidate.type === "Identifier" && names.includes(candidate.name) && isValueReference(candidate))) return true;
	const { parent } = node;
	if (parent.type === "MethodDefinition" && parent.value === node && !parent.computed && parent.key.type === "Identifier") {
		const methodName = parent.key.name;
		const className = parent.static ? enclosingClassName(parent) : void 0;
		return containsNode(body, (candidate) => candidate.type === "MemberExpression" && !candidate.computed && candidate.property.type === "Identifier" && candidate.property.name === methodName && (candidate.object.type === "ThisExpression" || className !== void 0 && candidate.object.type === "Identifier" && candidate.object.name === className));
	}
	return false;
}
const noExplicitReturnTypes = defineRule({
	meta: {
		type: "suggestion",
		schema: [],
		docs: { description: "Infer return types on function implementations." },
		messages: { noExplicitReturnType: "Remove the explicit return type and let it be inferred; pin a contract with a typed variable or `satisfies` at the return site instead." }
	},
	create(context) {
		function check(node) {
			if (node.body !== null && node.returnType !== void 0 && node.returnType !== null && node.returnType.typeAnnotation.type !== "TSTypePredicate" && node.returnType.typeAnnotation.type !== "TSNeverKeyword" && !isSuspendedThunk(node) && !isSelfRecursive(node)) context.report({
				node: node.returnType,
				messageId: "noExplicitReturnType"
			});
		}
		return {
			FunctionDeclaration: check,
			FunctionExpression: check,
			ArrowFunctionExpression: check
		};
	}
});
// src/rules/no-fixed-sleep.ts
const defaultRunNow = [
	"act",
	"waitFor",
	"then",
	"catch",
	"finally",
	"step"
];
const noFixedSleepOptions = z.tuple([z.object({ runNow: z.array(z.string()).optional() })]).or(z.tuple([]));
const testCallees = /* @__PURE__ */ new Set([
	"test",
	"it",
	"beforeEach",
	"afterEach",
	"beforeAll",
	"afterAll"
]);
const timerModules = /* @__PURE__ */ new Set(["node:timers/promises", "timers/promises"]);
const storyFile = /\.stories\.[cm]?[jt]sx?$/u;
function timerProperty(node) {
	if (!node.computed && node.property.type === "Identifier") return node.property.name;
	if (node.computed && node.property.type === "Literal") return node.property.value;
	return null;
}
const timerBinding = (source, node) => {
	if (node.type === "MemberExpression") {
		const property = timerProperty(node);
		const object = timerBinding(source, node.object);
		if (object === "namespace") return property === "setTimeout" || property === "scheduler" ? property : void 0;
		return object === "scheduler" && property === "wait" ? "setTimeout" : void 0;
	}
	if (node.type !== "Identifier") return;
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const definition = scope.set.get(node.name)?.defs[0];
		if (!definition) continue;
		const { node: importedNode, parent } = definition;
		if (parent?.type !== "ImportDeclaration" || !timerModules.has(parent.source.value)) return;
		if (importedNode.type === "ImportSpecifier") {
			const imported = importedNode.imported.type === "Identifier" ? importedNode.imported.name : importedNode.imported.value;
			return imported === "setTimeout" || imported === "scheduler" ? imported : void 0;
		}
		return importedNode.type === "ImportNamespaceSpecifier" || importedNode.type === "ImportDefaultSpecifier" ? "namespace" : void 0;
	}
	return node.name === "scheduler" ? "scheduler" : void 0;
};
function isMember$1(node, object, property) {
	return node.type === "MemberExpression" && node.object.type === "Identifier" && node.object.name === object && node.property.type === "Identifier" && !node.computed && node.property.name === property;
}
function isSetTimeout(node) {
	return node.type === "Identifier" && node.name === "setTimeout" || isMember$1(node, "globalThis", "setTimeout") || isMember$1(node, "window", "setTimeout");
}
const calleeRoot = (node) => {
	if (node.type === "CallExpression") return calleeRoot(node.callee);
	if (node.type === "MemberExpression") return calleeRoot(node.object);
	if (node.type === "TaggedTemplateExpression") return calleeRoot(node.tag);
	return node.type === "Identifier" ? node.name : void 0;
};
function calleeName(node) {
	if (node.type === "Identifier") return node.name;
	return node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier" ? node.property.name : void 0;
}
function fakeTimerScope(node, runNow, isStory) {
	let current = node;
	let sharedSetup = false;
	while (current.type !== "Program") {
		const call = current.type === "ArrowFunctionExpression" || current.type === "FunctionExpression" ? current.parent : null;
		if (isStoryPlay(call, isStory)) return current;
		const name = call?.type === "CallExpression" ? calleeRoot(call.callee) : void 0;
		const member = call?.type === "CallExpression" && call.callee.type === "MemberExpression" ? calleeName(call.callee) : void 0;
		if (member !== void 0 && (defaultRunNow.includes(member) || runNow.has(member))) {
			current = current.parent;
			continue;
		}
		if (sharedSetup) {
			if (name === "describe" || name === "suite") return current;
		} else if (testCallees.has(name ?? "")) {
			if (name === "beforeEach" || name === "beforeAll") sharedSetup = true;
			else return current;
		}
		current = current.parent;
	}
	return current;
}
function isStoryPlay(node, isStory) {
	if (!isStory || node?.type !== "Property" || node.computed) return false;
	return node.key.type === "Identifier" && node.key.name === "play" || node.key.type === "Literal" && node.key.value === "play";
}
const inTestBody = (node, runNow, isStory) => {
	let current = node.parent;
	while (current && current.type !== "ArrowFunctionExpression" && current.type !== "FunctionExpression" && current.type !== "FunctionDeclaration") current = current.parent;
	const parent = current?.parent;
	if (isStoryPlay(parent, isStory)) return true;
	if (parent?.type !== "CallExpression") return false;
	if (testCallees.has(calleeRoot(parent.callee) ?? "")) return true;
	return runNow.has(calleeName(parent.callee) ?? "") && inTestBody(parent, runNow, isStory);
};
function scheduled(body) {
	if (body?.type !== "BlockStatement") return body;
	const [statement, ...rest] = body.body;
	return statement?.type === "ExpressionStatement" && rest.length === 0 ? statement.expression : null;
}
function resolvesAfterTimeout(node) {
	const [executor] = node.arguments;
	if (!executor || executor.type !== "ArrowFunctionExpression" && executor.type !== "FunctionExpression") return false;
	const [resolve] = executor.params;
	if (resolve?.type !== "Identifier") return false;
	const call = scheduled(executor.body);
	if (call?.type !== "CallExpression" || !isSetTimeout(call.callee)) return false;
	const [handler] = call.arguments;
	if (handler?.type === "Identifier") return handler.name === resolve.name;
	if (handler?.type !== "ArrowFunctionExpression" && handler?.type !== "FunctionExpression") return false;
	const settle = scheduled(handler.body);
	return settle?.type === "CallExpression" && settle.callee.type === "Identifier" && settle.callee.name === resolve.name;
}
const idleStates = /* @__PURE__ */ new Set([
	"networkidle",
	"networkidle0",
	"networkidle2"
]);
function isIdleState(node) {
	return node?.type === "Literal" && idleStates.has(String(node.value));
}
function isTimedWait(node) {
	const { callee } = node;
	if (callee.type !== "MemberExpression" || callee.computed || callee.property.type !== "Identifier") return false;
	const [state] = node.arguments;
	return callee.property.name === "waitForTimeout" || callee.property.name === "waitForLoadState" && isIdleState(state);
}
function waitsUntilIdle(node) {
	return node.type === "Property" && !node.computed && node.key.type === "Identifier" && node.key.name === "waitUntil" && isIdleState(node.value);
}
function returned(node) {
	if (node?.type !== "ArrowFunctionExpression" && node?.type !== "FunctionExpression" && node?.type !== "FunctionDeclaration") return null;
	const { body } = node;
	if (body?.type !== "BlockStatement") return body ?? null;
	const last = body.body.at(-1);
	return last?.type === "ReturnStatement" ? last.argument : null;
}
const noFixedSleep = defineRule({
	meta: {
		type: "problem",
		schema: [{
			type: "object",
			properties: {
				...allowlistProperties,
				runNow: {
					type: "array",
					items: { type: "string" }
				}
			},
			additionalProperties: false
		}],
		docs: { description: "Disallow awaiting a fixed real-time sleep in a test or hook body, and Playwright's timed waits anywhere." },
		messages: {
			sleep: "Replace this fixed sleep with a signal: await the operation itself or a promise its handler resolves. To move time, use fake timers (vi.useFakeTimers() or jest.useFakeTimers()) and advance them. A sleep guesses how long real work takes and fails under CPU load.",
			timedWait: "Replace this timed Playwright wait with the state you need: a web-first assertion (await expect(locator).toBeVisible()), page.waitForResponse, page.waitForEvent or page.waitForFunction. waitForTimeout and networkidle guess how long real work takes and fail under CPU load.",
			stale: "This file now has {{count}} fixed sleeps; lower its no-fixed-sleep allowlist entry for {{path}} in .oxlintrc.jsonc to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		const [options] = noFixedSleepOptions.parse(context.options);
		const runNow = new Set(options?.runNow ?? defaultRunNow);
		const isStory = storyFile.test(context.filename.replaceAll("\\", "/"));
		const sleeps = [];
		const fakeTimers = /* @__PURE__ */ new Set();
		const blockingSleeps = [];
		const timedWaits = [];
		const helpers = /* @__PURE__ */ new Map();
		const helperCalls = [];
		function recordHelper(name, node) {
			const value = returned(node);
			if (value) helpers.set(name, value);
		}
		function isSleep(node) {
			if (node.type === "NewExpression") return node.callee.type === "Identifier" && node.callee.name === "Promise" && resolvesAfterTimeout(node);
			if (node.type !== "CallExpression") return false;
			return timerBinding(context.sourceCode, node.callee) === "setTimeout" || isMember$1(node.callee, "Bun", "sleep");
		}
		function usesFakeTimers(node) {
			let current = node;
			while (current) {
				if (fakeTimers.has(current)) return true;
				current = current.parent;
			}
			return false;
		}
		return {
			CallExpression(node) {
				if (isMember$1(node.callee, "vi", "useFakeTimers") || isMember$1(node.callee, "jest", "useFakeTimers")) fakeTimers.add(fakeTimerScope(node, runNow, isStory));
				if (isTimedWait(node)) timedWaits.push(node);
				if (isMember$1(node.callee, "Bun", "sleepSync") && inTestBody(node, runNow, isStory)) blockingSleeps.push(node);
			},
			Property(node) {
				if (waitsUntilIdle(node)) timedWaits.push(node);
			},
			FunctionDeclaration(node) {
				if (node.id) recordHelper(node.id.name, node);
			},
			VariableDeclarator(node) {
				if (node.id.type === "Identifier") recordHelper(node.id.name, node.init);
			},
			AwaitExpression(node) {
				if (!inTestBody(node, runNow, isStory)) return;
				const { argument } = node;
				if (isSleep(argument)) sleeps.push(node);
				else if (argument.type === "CallExpression" && argument.callee.type === "Identifier") helperCalls.push([node, argument.callee.name]);
			},
			ReturnStatement(node) {
				if (node.argument && isSleep(node.argument) && inTestBody(node, runNow, isStory)) sleeps.push(node.argument);
			},
			ArrowFunctionExpression(node) {
				if (isSleep(node.body) && inTestBody(node.body, runNow, isStory)) sleeps.push(node.body);
			},
			"Program:exit"(program) {
				for (const [node, name] of helperCalls) {
					const value = helpers.get(name);
					if (value && isSleep(value)) sleeps.push(node);
				}
				reportAllowed(context, program, [
					...sleeps.filter((node) => !usesFakeTimers(node)),
					...blockingSleeps,
					...timedWaits
				], "sleep", void 0, (node) => timedWaits.includes(node) ? "timedWait" : "sleep");
			}
		};
	}
});
// src/rules/no-flake-masking.ts
const testFunctions = /* @__PURE__ */ new Set([
	"test",
	"it",
	"describe",
	"suite"
]);
const configTimeouts = /* @__PURE__ */ new Set(["testTimeout", "hookTimeout"]);
const testTimeouts = /* @__PURE__ */ new Set(["timeout"]);
function keyName$2(property) {
	if (property.type !== "Property" || property.computed) return null;
	if (property.key.type === "Identifier") return property.key.name;
	return property.key.type === "Literal" ? String(property.key.value) : null;
}
function rootIdentifier(initial) {
	let node = initial;
	while (node.type === "MemberExpression" || node.type === "CallExpression" || node.type === "TaggedTemplateExpression") if (node.type === "TaggedTemplateExpression") node = node.tag;
	else node = node.type === "MemberExpression" ? node.object : node.callee;
	return node.type === "Identifier" ? node : null;
}
function memberName(node) {
	return node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier" ? node.property.name : null;
}
function variableOf$2(source, node, name) {
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(name);
		if (variable) return variable;
	}
	return null;
}
const testBinding = (source, identifier, seen = /* @__PURE__ */ new Set()) => {
	const variable = variableOf$2(source, identifier, identifier.name);
	if (variable === null || variable.defs.length === 0) return true;
	if (seen.has(variable)) return false;
	seen.add(variable);
	return variable.defs.every(({ type, node }) => {
		if (type === "ImportBinding") return true;
		if (type !== "Variable" || node.type !== "VariableDeclarator" || node.init === null) return false;
		const root = rootIdentifier(node.init);
		return root !== null && testBinding(source, root, seen);
	});
};
function playwrightImport(source, identifier) {
	if (identifier.type !== "Identifier") return false;
	return variableOf$2(source, identifier, identifier.name)?.defs.some(({ type, parent }) => type === "ImportBinding" && parent?.type === "ImportDeclaration" && parent.source.value === "@playwright/test") ?? false;
}
function testIdentifier(source, node) {
	return node.type === "Identifier" && testFunctions.has(node.name) && testBinding(source, node);
}
function testInfoParameter(source, node) {
	if (node.type !== "Identifier") return false;
	const variable = variableOf$2(source, node, node.name);
	const [definition] = variable?.defs ?? [];
	if (variable?.defs.length !== 1 || definition?.type !== "Parameter") return false;
	const fn = definition.node;
	if (fn.type !== "ArrowFunctionExpression" && fn.type !== "FunctionExpression" || fn.params[1] !== definition.name || fn.parent.type !== "CallExpression" || !fn.parent.arguments.includes(fn)) return false;
	const { callee } = fn.parent;
	const member = memberName(callee);
	if (callee.type === "Identifier") return testIdentifier(source, callee);
	return callee.type === "MemberExpression" && member !== null && member !== "each" && member !== "for" && member !== "extend" && testIdentifier(source, callee.object);
}
function playwrightTimeoutTarget(source, node) {
	const { callee } = node;
	const name = memberName(callee);
	if (callee.type !== "MemberExpression" || name !== "setTimeout" && name !== "slow") return false;
	const [first] = node.arguments;
	if (name === "slow" && (first?.type === "TemplateLiteral" || first?.type === "Literal" && typeof first.value === "string")) return false;
	const { object } = callee;
	if (object.type === "CallExpression") return object.callee.type === "MemberExpression" && memberName(object.callee) === "info" && testIdentifier(source, object.callee.object);
	return testIdentifier(source, object) || testInfoParameter(source, object);
}
function zero(node) {
	return node?.type === "Literal" && node.value === 0;
}
const noFlakeMasking = defineRule({
	meta: {
		type: "problem",
		schema: allowlistSchema,
		docs: { description: "Fix flaky tests at their cause instead of retrying them or raising their timeouts." },
		messages: {
			retry: "Do not retry tests. A test that passes on rerun is a flake: wait on the event it depends on and file the failure under the flaky-test tracker.",
			timeout: "Do not raise a test's timeout. Wait on the event the test depends on, or move slow shared setup into a beforeAll hook.",
			stale: "This file now has {{count}} test timeout bumps; lower its no-flake-masking allowlist entry for {{path}} in .oxlintrc.jsonc to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		const source = context.sourceCode;
		const timeouts = [];
		function testCall(node) {
			const root = rootIdentifier(node.callee);
			const member = memberName(node.callee);
			return root !== null && testFunctions.has(root.name) && member !== "each" && member !== "for" && member !== "extend" && member !== "scoped" && member !== "override" && member !== "configure" && testBinding(source, root);
		}
		function inspect(node, keys) {
			if (node?.type !== "ObjectExpression") return;
			for (const property of node.properties) {
				const key = keyName$2(property);
				if (key === "retry") context.report({
					node: property,
					messageId: "retry"
				});
				else if (key !== null && keys.has(key)) timeouts.push(property);
			}
		}
		function inspectRetries(node) {
			if (node?.type !== "ObjectExpression") return;
			for (const property of node.properties) {
				if (property.type !== "Property") continue;
				const key = keyName$2(property);
				if (key === "retries" && !zero(property.value)) context.report({
					node: property,
					messageId: "retry"
				});
				else if (key === "projects" && property.value.type === "ArrayExpression") for (const project of property.value.elements) inspectRetries(project);
			}
		}
		return {
			CallExpression(node) {
				const { callee } = node;
				const member = memberName(callee);
				if (callee.type === "MemberExpression" && callee.object.type === "Identifier" && callee.object.name === "vi" && member === "setConfig") {
					inspect(node.arguments[0], configTimeouts);
					return;
				}
				if (callee.type === "MemberExpression" && callee.object.type === "Identifier" && callee.object.name === "jest" && member === "retryTimes") {
					if (!zero(node.arguments[0])) context.report({
						node,
						messageId: "retry"
					});
					return;
				}
				if (callee.type === "Identifier" && callee.name === "defineConfig" && playwrightImport(source, callee)) {
					inspectRetries(node.arguments[0]);
					return;
				}
				if (member === "configure" && callee.type === "MemberExpression" && memberName(callee.object) === "describe") {
					const root = rootIdentifier(callee);
					if (root !== null && testBinding(source, root)) {
						const [options] = node.arguments;
						inspectRetries(options);
						if (options?.type === "ObjectExpression") {
							for (const property of options.properties) if (keyName$2(property) === "timeout") timeouts.push(property);
						}
					}
					return;
				}
				if (playwrightTimeoutTarget(source, node)) {
					timeouts.push(node);
					return;
				}
				if (!testCall(node)) return;
				const [, second, third] = node.arguments;
				inspect(second, testTimeouts);
				inspect(third, testTimeouts);
				if (third !== void 0 && second?.type !== "ObjectExpression" && third.type !== "ObjectExpression" && third.type !== "ArrowFunctionExpression" && third.type !== "FunctionExpression") timeouts.push(third);
			},
			"Program:exit"(program) {
				reportAllowed(context, program, timeouts, "timeout");
			},
			Property(node) {
				if (keyName$2(node) === "test") inspect(node.value, configTimeouts);
			}
		};
	}
});
// src/rules/no-github-scripts.ts
const checkedDirectories = /* @__PURE__ */ new Set();
const noGithubScripts = defineRule({
	meta: {
		type: "problem",
		schema: [],
		docs: { description: "Keep Python, TypeScript, and shell script files out of .github." },
		messages: { forbidden: "Forbidden files in .github: {{files}}. Use native tool features and maintained GitHub Actions instead of repository-owned CI scripts." }
	},
	create(context) {
		const { cwd } = context;
		if (checkedDirectories.has(cwd)) return {};
		checkedDirectories.add(cwd);
		let root = cwd;
		while (!existsSync(join(root, ".git"))) {
			const parent = dirname(root);
			if (parent === root) return {};
			root = parent;
		}
		const directory = join(root, ".github");
		if (!existsSync(directory)) return {};
		const files = readdirSync(directory, {
			recursive: true,
			withFileTypes: true
		}).filter((entry) => !entry.isDirectory() && /\.(?:py|ts|sh)$/iu.test(entry.name)).map((entry) => relative(root, join(entry.parentPath, entry.name))).toSorted();
		return { Program(node) {
			if (files.length > 0) context.report({
				node,
				messageId: "forbidden",
				data: { files: files.join(", ") }
			});
		} };
	}
});
// src/rules/no-imported-mutation.ts
function root(node) {
	let current = node;
	while (current.type === "MemberExpression") current = current.object;
	return current.type === "Identifier" ? current : void 0;
}
function imported(scope, name) {
	for (let current = scope; current; current = current.upper) {
		const variable = current.set.get(name);
		if (variable) return variable.defs.some((definition) => definition.type === "ImportBinding" || definition.node.type === "ImportSpecifier" || definition.node.type === "ImportDefaultSpecifier" || definition.node.type === "ImportNamespaceSpecifier");
	}
	return false;
}
const mutators = {
	Object: [
		"assign",
		"defineProperty",
		"defineProperties"
	],
	Reflect: [
		"set",
		"defineProperty",
		"deleteProperty"
	]
};
function mutatedArgument(node) {
	const { callee } = node;
	if (callee.type !== "MemberExpression" || callee.computed || callee.object.type !== "Identifier" || callee.property.type !== "Identifier") return null;
	if (!mutators[callee.object.name]?.includes(callee.property.name)) return null;
	const [target] = node.arguments;
	return target && target.type !== "SpreadElement" ? target : null;
}
const noImportedMutation = defineRule({
	meta: {
		type: "problem",
		schema: allowlistSchema,
		docs: { description: "Inject test values through options or bindings instead of assigning to, defining or deleting properties of an imported module's object." },
		messages: {
			mutation: "Assigning to, defining or deleting a property of an imported binding (including through Object.assign and Reflect) mutates shared module state that every other test in the isolate reads, and a failed restore leaks it. Inject the value through the function's options, the Worker's test binding or a declared test seam, and make the module value readonly.",
			stale: "This file now has {{count}} imported-binding mutations; lower its no-imported-mutation allowlist entry for {{path}} in .oxlintrc.jsonc to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		if (!/\.(?:test|spec|fixture|test-utils)\.[cm]?[jt]sx?$/u.test(context.filename)) return {};
		const violations = [];
		function record(node, expression) {
			const target = root(expression);
			if (target && imported(context.sourceCode.getScope(target), target.name)) violations.push(node);
		}
		return {
			AssignmentExpression(node) {
				if (node.left.type === "MemberExpression") record(node, node.left);
			},
			CallExpression(node) {
				const target = mutatedArgument(node);
				if (target) record(node, target);
			},
			UnaryExpression(node) {
				if (node.operator === "delete" && node.argument.type === "MemberExpression") record(node, node.argument);
			},
			UpdateExpression(node) {
				if (node.argument.type === "MemberExpression") record(node, node.argument);
			},
			"Program:exit"(program) {
				reportAllowed(context, program, violations, "mutation");
			}
		};
	}
});
// src/rules/no-inline-hex-encoding.ts
function isHexByte(node) {
	const [width, fill] = node.arguments;
	const { callee } = node;
	if (callee.type !== "MemberExpression" || callee.property.type !== "Identifier" || callee.property.name !== "padStart" || width?.type !== "Literal" || width.value !== 2 || fill?.type !== "Literal" || fill.value !== "0") return false;
	const radix = callee.object;
	return radix.type === "CallExpression" && radix.callee.type === "MemberExpression" && radix.callee.property.type === "Identifier" && radix.callee.property.name === "toString" && radix.arguments[0]?.type === "Literal" && radix.arguments[0].value === 16;
}
const loops = /* @__PURE__ */ new Set([
	"DoWhileStatement",
	"ForInStatement",
	"ForOfStatement",
	"ForStatement",
	"WhileStatement"
]);
function isByteMapper(node) {
	let child = node;
	let current = node.parent;
	while (current) {
		if (loops.has(current.type) && "body" in current && current.body === child) return true;
		if (current.type === "ArrowFunctionExpression" || current.type === "FunctionExpression") {
			const call = current.parent;
			if (call.type !== "CallExpression") return false;
			const { callee } = call;
			return callee.type === "MemberExpression" && callee.property.type === "Identifier" && (callee.property.name === "map" || callee.property.name === "reduce" || callee.property.name === "from" && callee.object.type === "Identifier" && callee.object.name === "Array");
		}
		child = current;
		current = current.parent;
	}
	return false;
}
const noInlineHexEncoding = defineRule({
	meta: {
		type: "problem",
		schema: [],
		docs: { description: "Disallow per-byte toString(16).padStart(2, '0') hex encoding; use Uint8Array.prototype.toHex() or one shared helper." },
		messages: { inlineHex: "Inline byte hex encoding: use Uint8Array.prototype.toHex() or one shared helper instead of a per-byte toString(16).padStart(2, '0') loop." }
	},
	create(context) {
		return { CallExpression(node) {
			if (isHexByte(node) && isByteMapper(node)) context.report({
				node,
				messageId: "inlineHex"
			});
		} };
	}
});
// src/rules/no-parameter-branch.ts
function assertionArgument(node) {
	let child = node;
	for (let { parent } = child; parent; {parent} = parent) {
		const argumentNode = child;
		if (parent.type === "CallExpression" && parent.arguments.some((argument) => argument === argumentNode) && isExpectChain(parent)) return true;
		child = parent;
	}
	return false;
}
function readsCaseParameter(source, condition) {
	for (let scope = source.getScope(condition); scope; scope = scope.upper) for (const variable of scope.variables) if (variable.defs.some(({ type, node }) => type === "Parameter" && isTableCallback(node)) && variable.references.some((reference) => reference.isRead() && reference.identifier.range[0] >= condition.range[0] && reference.identifier.range[1] <= condition.range[1])) return true;
	return false;
}
function insideTest(node) {
	for (let { parent } = node; parent; {parent} = parent) if (isTestCallback(parent)) return true;
	return false;
}
const noParameterBranch = defineRule({
	meta: {
		type: "problem",
		schema: allowlistSchema,
		docs: { description: "Keep parameterised test expectations in the case table." },
		messages: {
			branch: "The expected value for a case belongs in the case table, not in a branch on the parameter; split the test or give the table an explicit expectation column.",
			stale: "This file now has {{count}} parameter branches; lower its no-parameter-branch allowlist entry for {{path}} in .oxlintrc.jsonc to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		const branches = [];
		function check(node) {
			const condition = node.type === "SwitchStatement" ? node.discriminant : node.test;
			if (insideTest(node) && assertionArgument(node) && readsCaseParameter(context.sourceCode, condition)) branches.push(node);
		}
		return {
			ConditionalExpression: check,
			IfStatement: check,
			SwitchStatement: check,
			"Program:exit"(program) {
				reportAllowed(context, program, branches, "branch");
			}
		};
	}
});
// src/rules/no-project-max-workers.ts
function keyName$1(node) {
	if (node.type !== "Property") return null;
	if (!node.computed && node.key.type === "Identifier") return node.key.name;
	return node.key.type === "Literal" ? node.key.value : null;
}
const noProjectMaxWorkers = defineRule({
	meta: {
		type: "problem",
		schema: [],
		docs: { description: "Reject ignored maxWorkers settings inside named Vitest projects." },
		messages: { workers: "Vitest 5 ignores project-level maxWorkers for file scheduling; files that must be serial need fileParallelism: false, otherwise delete this." }
	},
	create(context) {
		if (!/(?:^|\/)vitest[^/]*\.config\.[cm]?[jt]s$/u.test(context.physicalFilename.replaceAll("\\", "/"))) return {};
		return { Property(node) {
			if (keyName$1(node) !== "test" || node.value.type !== "ObjectExpression" || !node.value.properties.some((property) => keyName$1(property) === "name")) return;
			for (const property of node.value.properties) if (keyName$1(property) === "maxWorkers") context.report({
				node: property,
				messageId: "workers"
			});
		} };
	}
});
// src/rules/no-self-container-query.ts
const classAttribute = /^(?:class|className|\w+ClassName)$/u;
const containerUtility = /^!?@container(?:-size)?(?:\/(?<name>[\w-]+))?!?$/u;
const queryName = /\/(?<name>[\w-]+)$/u;
function segments(token) {
	const parts = [];
	let depth = 0;
	let start = 0;
	for (let index = 0; index < token.length; index += 1) {
		const character = token.charAt(index);
		if (character === "[" || character === "(") depth += 1;
		else if (character === "]" || character === ")") depth -= 1;
		else if (character === ":" && depth === 0) {
			parts.push(token.slice(start, index));
			start = index + 1;
		}
	}
	parts.push(token.slice(start));
	return parts;
}
function utilities(classes) {
	const containers = /* @__PURE__ */ new Set();
	const queries = [];
	for (const token of classes.split(/\s+/u).filter(Boolean)) {
		const parts = segments(token);
		const utility = parts.pop() ?? "";
		const container = containerUtility.exec(utility);
		if (container) containers.add(container.groups?.["name"] ?? "");
		for (const variant of parts) if (variant.startsWith("@")) queries.push({
			variant,
			name: queryName.exec(variant)?.groups?.["name"] ?? ""
		});
	}
	return {
		containers,
		queries
	};
}
function branchesOf(node, attribute) {
	const branches = /* @__PURE__ */ new Map();
	let child = node;
	while (child.parent && child !== attribute) {
		const { parent } = child;
		if (parent.type === "ConditionalExpression" && (parent.consequent === child || parent.alternate === child)) branches.set(parent, child);
		child = parent;
	}
	return branches;
}
function exclusive(left, right) {
	for (const [conditional, branch] of left) {
		const other = right.get(conditional);
		if (other && other !== branch) return true;
	}
	return false;
}
function classAttributeOf(node) {
	let current = node.parent;
	while (current) {
		if (current.type === "JSXAttribute") return current.name.type === "JSXIdentifier" && classAttribute.test(current.name.name) ? current : null;
		if (current.type === "JSXElement" || current.type === "JSXFragment") return null;
		current = current.parent;
	}
	return null;
}
const noSelfContainerQuery = defineRule({
	meta: {
		type: "problem",
		schema: [],
		docs: { description: "Disallow container query variants on the element that declares the container." },
		messages: { selfQuery: "{{variant}}: never matches this element's own @container; it queries an ancestor container. Move @container to a wrapper element." }
	},
	create(context) {
		const classes = /* @__PURE__ */ new Map();
		function collect(node, value) {
			const attribute = classAttributeOf(node);
			if (attribute && value) classes.set(attribute, [...classes.get(attribute) ?? [], {
				...utilities(value),
				branches: branchesOf(node, attribute)
			}]);
		}
		return {
			Literal(node) {
				collect(node, String(node.value));
			},
			TemplateElement(node) {
				collect(node, node.value.cooked);
			},
			"Program:exit"() {
				for (const [attribute, values] of classes) {
					const variants = new Set(values.flatMap((query) => query.queries.filter(({ name }) => values.some((container) => !exclusive(query.branches, container.branches) && (name === "" ? container.containers.size > 0 : container.containers.has(name)))).map(({ variant }) => variant)));
					for (const variant of variants) context.report({
						node: attribute,
						messageId: "selfQuery",
						data: { variant }
					});
				}
			}
		};
	}
});
// src/lib/test-file.ts
const supportName = /\.(?:test|spec|e2e|fixture|test-utils)\.[cm]?[jt]sx?$/u;
const supportDirectories = /* @__PURE__ */ new Set([
	"test",
	"tests",
	"__tests__",
	"e2e"
]);
function isTestSupportFile(filename) {
	const parts = filename.replaceAll("\\", "/").split("/");
	return supportName.test(parts.at(-1) ?? "") || parts.slice(0, -1).some((part) => supportDirectories.has(part));
}
// src/rules/no-shared-signal.ts
const collectors = /* @__PURE__ */ new Set(["describe", "suite"]);
const tests = /* @__PURE__ */ new Set(["test", "it"]);
function isMember(node, object, property) {
	return node.type === "MemberExpression" && node.object.type === "Identifier" && node.object.name === object && node.property.type === "Identifier" && !node.computed && node.property.name === property;
}
const callRoot = (node) => {
	if (node.type === "CallExpression") return callRoot(node.callee);
	if (node.type === "MemberExpression") return callRoot(node.object);
	return node.type === "Identifier" ? node.name : void 0;
};
function isCollector(node) {
	return (node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression") && node.parent.type === "CallExpression" && node.parent.arguments.includes(node) && collectors.has(callRoot(node.parent.callee) ?? "");
}
function sharedAcrossTests(node) {
	let stored = false;
	for (let current = node.parent; current; current = current.parent) {
		if (current.type === "VariableDeclarator" || current.type === "AssignmentExpression" || current.type === "PropertyDefinition") stored = true;
		if (current.type === "AwaitExpression" && !stored) return false;
		if ((current.type === "ArrowFunctionExpression" || current.type === "FunctionExpression" || current.type === "FunctionDeclaration") && !isCollector(current)) return false;
	}
	return stored;
}
const noSharedSignal = defineRule({
	meta: {
		type: "problem",
		schema: allowlistSchema,
		docs: { description: "Disallow storing an AbortSignal.timeout at module or describe scope of a test file, and sharing one AbortController across its tests." },
		messages: {
			timeout: "This AbortSignal.timeout starts counting when the module loads, so fixtures and earlier tests spend its budget and a later request aborts. Create the signal where the request is made, for example with a function that returns fresh request options per call.",
			controller: "This AbortController is shared by every test in the file: once one test aborts it, every later test sees an aborted signal. Create the controller inside the test or in beforeEach.",
			stale: "This file now has {{count}} shared signals; lower its no-shared-signal allowlist entry for {{path}} in .oxlintrc.jsonc to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		const violations = [];
		const controllers = /* @__PURE__ */ new Set();
		let hasTests = false;
		if (!isTestSupportFile(context.physicalFilename)) return {};
		return {
			CallExpression(node) {
				if (tests.has(callRoot(node.callee) ?? "")) hasTests = true;
				if (isMember(node.callee, "AbortSignal", "timeout") && sharedAcrossTests(node)) violations.push(node);
			},
			NewExpression(node) {
				if (node.callee.type === "Identifier" && node.callee.name === "AbortController" && node.parent.type === "VariableDeclarator" && node.parent.parent.type === "VariableDeclaration" && node.parent.parent.kind === "const" && sharedAcrossTests(node)) {
					violations.push(node);
					controllers.add(node);
				}
			},
			"Program:exit"(program) {
				reportAllowed(context, program, violations.filter((node) => hasTests || !controllers.has(node)), "timeout", void 0, (node) => controllers.has(node) ? "controller" : "timeout");
			}
		};
	}
});
// src/rules/no-silent-catch.ts
function isEmptyValue(node) {
	return node.type === "Identifier" && node.name === "undefined" || node.type === "Literal" && node.value === null || node.type === "UnaryExpression" && node.operator === "void" && node.argument.type === "Literal";
}
function isSilentHandler(node) {
	if (node?.type !== "ArrowFunctionExpression" && node?.type !== "FunctionExpression") return false;
	const { body } = node;
	if (body?.type === "BlockStatement") return body.body.length === 0;
	return body !== null && isEmptyValue(body);
}
function methodName(node) {
	if (node?.type !== "CallExpression" || node.callee.type !== "MemberExpression" || node.callee.property.type !== "Identifier") return;
	return node.callee.property.name;
}
function silencesRejection(node) {
	const method = methodName(node);
	return method === "catch" && isSilentHandler(node.arguments[0]) || method === "then" && isSilentHandler(node.arguments[1]);
}
function chainedCall(node) {
	const { parent } = node;
	if (parent?.type === "ChainExpression") return parent;
	if (parent?.type !== "MemberExpression" || parent.object !== node) return;
	const call = parent.parent;
	return call.type === "CallExpression" && call.callee === parent && [
		"catch",
		"finally",
		"then"
	].includes(methodName(call) ?? "") ? call : void 0;
}
function isDiscarded(node) {
	let current = node;
	for (let next = chainedCall(current); next; next = chainedCall(current)) current = next;
	const { parent } = current;
	return parent?.type === "ExpressionStatement" || parent?.type === "UnaryExpression" && parent.operator === "void";
}
const noSilentCatch = defineRule({
	meta: {
		type: "problem",
		schema: allowlistSchema,
		docs: { description: "Disallow an empty rejection handler on a discarded promise; handle or record the rejection." },
		messages: {
			silentCatch: "Discarded promise with an empty rejection handler: the failure disappears. Await it, or record the error in the handler (and hand the promise to waitUntil where the runtime offers one).",
			stale: "This file now has {{count}} discarded silent catches; lower its no-silent-catch allowlist entry for {{path}} in .oxlintrc.jsonc to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		if (isTestFile(context.physicalFilename)) return {};
		const violations = [];
		return {
			CallExpression(node) {
				if (silencesRejection(node) && isDiscarded(node)) violations.push(node);
			},
			"Program:exit"(program) {
				reportAllowed(context, program, violations, "silentCatch");
			}
		};
	}
});
// src/rules/no-stale-render-assertion.ts
const browserTest$1 = /\.browser\.test\.[cm]?[jt]sx?$/u;
const renders = /(?:\brenderHook\s*\(|\.rerender\s*\(|\bact\s*\(|\bexpect\s*\.\s*element\s*\()/u;
function propertyName$2(node) {
	return node.property.type === "Identifier" && !node.computed ? node.property.name : void 0;
}
function renderedHook(node) {
	let current = node.type === "ChainExpression" ? node.expression : node;
	while (current.type === "MemberExpression") {
		if (propertyName$2(current) === "current" && current.object.type === "MemberExpression" && propertyName$2(current.object) === "result" && current.object.object.type === "Identifier") return current.object.object.name;
		current = current.object;
	}
	return null;
}
function assertedHook(node) {
	const [argument] = node.arguments;
	return node.callee.type === "Identifier" && node.callee.name === "expect" && argument ? renderedHook(argument) : null;
}
function awaited(node) {
	for (let current = node; current.parent; current = current.parent) {
		if (current.parent.type === "AwaitExpression") return true;
		if (current.parent.type !== "MemberExpression" && current.parent.type !== "CallExpression") return false;
	}
	return false;
}
function awaitedExpression(statement) {
	if (statement.type === "ExpressionStatement" && statement.expression.type === "AwaitExpression") return statement.expression.argument;
	if (statement.type === "VariableDeclaration") {
		const expression = statement.declarations.find(({ init }) => init?.type === "AwaitExpression")?.init;
		return expression?.type === "AwaitExpression" ? expression.argument : null;
	}
	return null;
}
function polledCallback(expression) {
	let current = expression;
	while (current.type === "CallExpression") {
		const { callee } = current;
		if (callee.type !== "MemberExpression") return null;
		if (callee.object.type === "Identifier") {
			const method = propertyName$2(callee);
			if (callee.object.name === "expect" && method === "poll" || callee.object.name === "vi" && (method === "waitFor" || method === "waitUntil")) return current.arguments[0] ?? null;
			return null;
		}
		current = callee.object;
	}
	return null;
}
const noStaleRenderAssertion = defineRule({
	meta: {
		type: "problem",
		schema: [],
		docs: { description: "Require a rendered hook value to be polled, not read synchronously after a poll on other state." },
		messages: { stale: "{{hook}}.result.current is the last React render, and the awaited poll before it watched {{polled}}, which updates a macrotask before the component re-renders (query cache, store, recorder). The sample that satisfied the poll can land inside that window, so this synchronous read sees the previous render. Poll the rendered value instead: await expect.poll(() => {{hook}}.result.current).toStrictEqual(expected)." }
	},
	create(context) {
		if (!browserTest$1.test(context.physicalFilename)) return {};
		const { text } = context.sourceCode;
		function slice(node) {
			return text.slice(node.range[0], node.range[1]);
		}
		return { CallExpression(node) {
			const hook = assertedHook(node);
			if (!hook || awaited(node)) return;
			const location = enclosingStatement(node);
			if (!location) return;
			const { block, statement } = location;
			const reads = new RegExp(`\\b${hook}\\s*\\.\\s*result\\b`, "u");
			const preceding = [];
			for (const candidate of block.body) {
				if (candidate === statement) break;
				preceding.push(candidate);
			}
			for (const candidate of preceding.toReversed()) {
				const expression = awaitedExpression(candidate);
				if (!expression) continue;
				const callback = polledCallback(expression);
				if (!callback) {
					if (renders.test(slice(expression))) return;
					continue;
				}
				const polled = slice(callback);
				if (reads.test(polled)) return;
				context.report({
					node,
					messageId: "stale",
					data: {
						hook,
						polled: polled.replaceAll(/\s+/gu, " ")
					}
				});
				return;
			}
		} };
	}
});
// src/rules/no-styling-class-assertion.ts
const browserTest = /\.browser\.test\.tsx?$/u;
const stylingToken = /(?<![\w-])(?:(?:text|bg|border|fill|stroke)-[\w-]*foreground|bg-disabled|bg-component|bg-transparent|bg-\(--|opacity-|invisible|hidden|sr-only)|dark:/u;
function argumentText(node) {
	if (node?.type === "Literal") return "regex" in node ? node.regex.pattern : String(node.value);
	if (node?.type === "TemplateLiteral") return node.quasis.map(({ value }) => value.cooked ?? value.raw).join(" ");
	return "";
}
const noStylingClassAssertion = defineRule({
	meta: {
		type: "problem",
		schema: allowlistSchema,
		docs: { description: "Assert accessible state in browser tests, not the colour-role or visibility classes that style it." },
		messages: {
			styling: "Do not assert a styling class in a browser test. Assert the state it encodes: toBeDisabled(), aria-disabled, toBeVisible(), the role and accessible name, or a data-state attribute.",
			stale: "This file now has {{count}} styling class assertions; lower its no-styling-class-assertion allowlist entry for {{path}} in .oxlintrc.jsonc to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		const violations = [];
		if (!browserTest.test(context.physicalFilename.replaceAll("\\", "/"))) return {};
		return {
			CallExpression(node) {
				const { callee } = node;
				if (callee.type === "MemberExpression" && !callee.computed && callee.property.type === "Identifier" && callee.property.name === "toHaveClass" && node.arguments.some((argument) => stylingToken.test(argumentText(argument)))) violations.push(node);
			},
			"Program:exit"(program) {
				reportAllowed(context, program, violations, "styling");
			}
		};
	}
});
// src/rules/no-test-doubles.ts
const appFactory = z.object({
	name: z.string().min(1),
	from: z.string().min(1)
});
const noTestDoublesOptions = z.tuple([z.object({ appFactories: z.array(appFactory).optional() })]).or(z.tuple([]));
const replacements = /* @__PURE__ */ new Set([
	"mockImplementation",
	"mockImplementationOnce",
	"mockReturnValue",
	"mockReturnValueOnce",
	"mockResolvedValue",
	"mockResolvedValueOnce",
	"mockRejectedValue",
	"mockRejectedValueOnce",
	"mockReturnThis",
	"withImplementation",
	"mockStepResult",
	"mockStepError"
]);
const tauriMockMethods = /* @__PURE__ */ new Set([
	"mockIPC",
	"mockWindows",
	"mockConvertFileSrc"
]);
const frameworkReplacements = /* @__PURE__ */ new Set([
	"stubGlobal",
	"mock",
	"doMock",
	"unstable_mockModule",
	"importMock",
	"mockObject",
	"createMockFromModule",
	"genMockFromModule",
	"setMock",
	"replaceProperty",
	"enableAutomock"
]);
const replacementGlobals = /* @__PURE__ */ new Set([
	"AbortController",
	"AbortSignal",
	"fetch",
	"isTauri",
	"__TAURI_INTERNALS__",
	"document",
	"CSS",
	"scrollTo",
	"scrollBy",
	"visualViewport",
	"addEventListener",
	"removeEventListener",
	"dispatchEvent",
	"CompressionStream",
	"DecompressionStream",
	"Worker",
	"SharedWorker",
	"WebSocket",
	"XMLHttpRequest",
	"ResizeObserver",
	"IntersectionObserver",
	"MutationObserver",
	"requestIdleCallback",
	"cancelIdleCallback",
	"requestAnimationFrame",
	"cancelAnimationFrame",
	"localStorage",
	"sessionStorage",
	"navigator",
	"Notification",
	"matchMedia",
	"open",
	"performance",
	"screen",
	"crypto",
	"Date",
	"FileReader",
	"BroadcastChannel",
	"innerWidth",
	"innerHeight",
	"devicePixelRatio"
]);
const documentReplacements = /* @__PURE__ */ new Set([
	"querySelector",
	"querySelectorAll",
	"getElementById",
	"createElement",
	"addEventListener",
	"removeEventListener",
	"dispatchEvent",
	"visibilityState",
	"hidden",
	"hasFocus",
	"modelContext"
]);
const navigatorReplacements = /* @__PURE__ */ new Set([
	"clipboard",
	"permissions",
	"storage",
	"serviceWorker",
	"gpu",
	"credentials",
	"userAgent",
	"userAgentData",
	"webdriver",
	"platform",
	"onLine",
	"modelContext"
]);
const storageReplacements = /* @__PURE__ */ new Set([
	"getItem",
	"setItem",
	"removeItem",
	"clear",
	"key",
	"length"
]);
const nestedReplacements = /* @__PURE__ */ new Map([
	["FileReader.prototype", /* @__PURE__ */ new Set([
		"abort",
		"readAsArrayBuffer",
		"readAsBinaryString",
		"readAsDataURL",
		"readAsText"
	])],
	["IntersectionObserver.prototype", /* @__PURE__ */ new Set([
		"observe",
		"unobserve",
		"disconnect",
		"takeRecords"
	])],
	["ResizeObserver.prototype", /* @__PURE__ */ new Set([
		"observe",
		"unobserve",
		"disconnect"
	])],
	["MutationObserver.prototype", /* @__PURE__ */ new Set([
		"observe",
		"disconnect",
		"takeRecords"
	])],
	["AbortController.prototype", /* @__PURE__ */ new Set(["abort", "signal"])],
	["AbortSignal", /* @__PURE__ */ new Set([
		"abort",
		"any",
		"timeout"
	])],
	["AbortSignal.prototype", /* @__PURE__ */ new Set([
		"aborted",
		"reason",
		"throwIfAborted"
	])],
	["Date", /* @__PURE__ */ new Set(["now"])],
	["Math", /* @__PURE__ */ new Set(["random"])],
	["performance", /* @__PURE__ */ new Set(["now"])],
	["crypto", /* @__PURE__ */ new Set(["randomUUID", "getRandomValues"])],
	["history", /* @__PURE__ */ new Set([
		"pushState",
		"replaceState",
		"go",
		"back",
		"forward"
	])],
	["Storage.prototype", storageReplacements],
	["localStorage", storageReplacements],
	["sessionStorage", storageReplacements],
	["navigator.clipboard", /* @__PURE__ */ new Set([
		"read",
		"readText",
		"write",
		"writeText"
	])],
	["navigator.credentials", /* @__PURE__ */ new Set([
		"get",
		"create",
		"store",
		"preventSilentAccess"
	])],
	["navigator.permissions", /* @__PURE__ */ new Set(["query"])],
	["navigator.storage", /* @__PURE__ */ new Set([
		"estimate",
		"persist",
		"persisted",
		"getDirectory"
	])],
	["navigator.userAgentData", /* @__PURE__ */ new Set(["getHighEntropyValues", "toJSON"])]
]);
function propertyName$1(source, node) {
	if (node.type !== "MemberExpression") return null;
	if (!node.computed && node.property.type === "Identifier") return node.property.name;
	return node.computed ? literalKey(source, node.property) : null;
}
function initializedOnce(variable) {
	return variable.defs.length === 1 && variable.references.every((reference) => !reference.isWrite() || reference.init);
}
function constantValue(source, node) {
	if (node.type !== "Identifier") return null;
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (!variable || variable.defs.length === 0) continue;
		for (const { node: definition, parent, type } of variable.defs) {
			if (type === "FunctionName" && definition.type === "FunctionDeclaration" && initializedOnce(variable)) return definition;
			if (definition.type === "VariableDeclarator" && definition.id.type === "Identifier" && parent?.type === "VariableDeclaration" && initializedOnce(variable)) return definition.init;
		}
		break;
	}
	return null;
}
function lexicalVariable(source, node) {
	if (node.type !== "Identifier") return null;
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (variable) return variable;
	}
	return null;
}
function sameMember(source, left, right) {
	let first = resolvedConstant(source, left);
	let second = resolvedConstant(source, right);
	const seen = /* @__PURE__ */ new Set();
	while (!seen.has(first)) {
		seen.add(first);
		if (first === second) return true;
		if (first.type === "Identifier" && second.type === "Identifier") return first.name === second.name && lexicalVariable(source, first) === lexicalVariable(source, second);
		if (first.type !== "MemberExpression" || second.type !== "MemberExpression") return false;
		const key = propertyName$1(source, first);
		if (key === null || key !== propertyName$1(source, second)) return false;
		first = resolvedConstant(source, first.object);
		second = resolvedConstant(source, second.object);
	}
	return false;
}
function delegatesSavedMember(source, initial, saved) {
	const node = resolvedConstant(source, initial);
	if (node.type !== "FunctionExpression" && node.type !== "FunctionDeclaration" || node.async || node.generator || node.body?.type !== "BlockStatement") return false;
	const [parameter] = node.params;
	if (node.params.length !== 1 || parameter?.type !== "RestElement" || parameter.argument.type !== "Identifier") return false;
	const statements = node.body.body;
	const last = statements.at(-1);
	if (last?.type !== "ReturnStatement" || statements.slice(0, -1).some((statement) => {
		if (statement.type !== "ExpressionStatement" || statement.expression.type !== "CallExpression") return true;
		const { callee, args } = invokedFunction(source, statement.expression);
		if (callee.type === "MemberExpression" && sameMember(source, callee.object, parameter.argument)) return true;
		const path = nativePropertyPath(source, callee);
		const [target] = args;
		return [
			"Reflect.set",
			"Reflect.defineProperty",
			"Reflect.deleteProperty",
			"Object.assign",
			"Object.defineProperty",
			"Object.defineProperties"
		].includes(path ?? "") && target !== void 0 && target !== null && sameMember(source, target, parameter.argument);
	})) return false;
	const result = last.argument;
	if (result?.type !== "CallExpression") return false;
	const callee = resolvedConstant(source, result.callee);
	if (callee.type !== "MemberExpression" || propertyName$1(source, callee) !== "apply" || callee.object.type !== "Identifier" || callee.object.name !== "Reflect" || !unshadowed(source, callee.object)) return false;
	const [original, receiver, args] = result.arguments;
	return result.arguments.length === 3 && original?.type === "Identifier" && lexicalVariable(source, original) === saved && receiver?.type === "ThisExpression" && args?.type === "Identifier" && lexicalVariable(source, parameter.argument) === lexicalVariable(source, args);
}
function destructuredReference(source, node) {
	if (node.type !== "Identifier") return null;
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (!variable || variable.defs.length === 0) continue;
		for (const { node: definition, parent } of variable.defs) {
			if (definition.type !== "VariableDeclarator" || definition.id.type !== "ObjectPattern" || parent?.type !== "VariableDeclaration" || !initializedOnce(variable) || !definition.init) continue;
			const property = definition.id.properties.find((value) => value.type === "Property" && value.value.type === "Identifier" && value.value.name === node.name);
			if (property?.type !== "Property") continue;
			if (!property.computed && property.key.type === "Identifier") return {
				object: definition.init,
				property: property.key.name
			};
			const key = literalKey(source, property.key);
			if (key !== null) return {
				object: definition.init,
				property: key
			};
		}
		break;
	}
	return null;
}
function resolvedConstant(source, initial) {
	const visited = /* @__PURE__ */ new Set();
	let node = initial;
	while (!visited.has(node)) {
		visited.add(node);
		if (node.type === "TSAsExpression" || node.type === "TSTypeAssertion" || node.type === "TSNonNullExpression" || node.type === "TSSatisfiesExpression") {
			node = node.expression;
			continue;
		}
		const value = constantValue(source, node);
		if (!value) break;
		node = value;
	}
	return node;
}
function literalKey(source, initial) {
	const node = initial ? resolvedConstant(source, initial) : void 0;
	if (node?.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0]?.value.cooked ?? null;
	return node?.type === "Literal" ? String(node.value) : null;
}
function namespaceImport(source, initial, specifier) {
	const node = resolvedConstant(source, initial);
	if (node.type !== "Identifier") return false;
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (variable === void 0 || variable.defs.length === 0) continue;
		return variable.defs.some(({ node: definition, parent }) => definition.type === "ImportNamespaceSpecifier" && parent?.type === "ImportDeclaration" && (specifier === void 0 ? parent.source.value === "vitest" || parent.source.value === "vite-plus/test" || parent.source.value === "@jest/globals" : parent.source.value === specifier));
	}
	return false;
}
function framework(source, initial) {
	const node = resolvedConstant(source, initial);
	if (node.type === "MemberExpression" && [
		"vi",
		"vitest",
		"jest"
	].includes(String(propertyName$1(source, node)))) return namespaceImport(source, node.object);
	const reference = destructuredReference(source, node);
	if (reference && [
		"vi",
		"vitest",
		"jest"
	].includes(reference.property)) return namespaceImport(source, reference.object);
	if (node.type !== "Identifier") return false;
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (variable === void 0 || variable.defs.length === 0) continue;
		return variable.defs.some(({ node: definition, parent }) => {
			if (parent?.type !== "ImportDeclaration" || definition.type !== "ImportSpecifier") return false;
			const name = definition.imported.type === "Identifier" ? definition.imported.name : definition.imported.value;
			return (parent.source.value === "vitest" || parent.source.value === "vite-plus/test") && (name === "vi" || name === "vitest") || parent.source.value === "@jest/globals" && name === "jest";
		});
	}
	return [
		"vi",
		"vitest",
		"jest"
	].includes(node.name);
}
function jestFramework(source, callee) {
	const target = resolvedConstant(source, callee);
	if (target.type !== "MemberExpression") return false;
	const node = resolvedConstant(source, target.object);
	if (node.type !== "Identifier") return false;
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (variable === void 0 || variable.defs.length === 0) continue;
		return variable.defs.some(({ parent }) => parent?.type === "ImportDeclaration" && parent.source.value === "@jest/globals");
	}
	return node.name === "jest";
}
function replacementMethod(source, node) {
	const visited = /* @__PURE__ */ new Set();
	let target = node;
	while (!visited.has(target)) {
		visited.add(target);
		if (target.type === "MemberExpression") {
			const method = propertyName$1(source, target);
			return method !== null && (replacements.has(method) || framework(source, target.object)) ? method : null;
		}
		const reference = destructuredReference(source, target);
		if (reference && (replacements.has(reference.property) || framework(source, reference.object))) return reference.property;
		if (target.type !== "Identifier") return null;
		let initializer;
		for (let scope = source.getScope(target); scope !== null; scope = scope.upper) {
			const variable = scope.set.get(target.name);
			if (!variable || variable.defs.length === 0) continue;
			for (const { node: definition, parent } of variable.defs) {
				if (definition.type !== "VariableDeclarator" || parent?.type !== "VariableDeclaration" || !initializedOnce(variable) || !definition.init) continue;
				if (definition.id.type === "Identifier") {
					initializer = definition.init;
					break;
				}
				if (definition.id.type === "ObjectPattern" && framework(source, definition.init)) {
					const { name } = target;
					const property = definition.id.properties.find((value) => value.type === "Property" && value.value.type === "Identifier" && value.value.name === name);
					if (property?.type === "Property") {
						if (!property.computed && property.key.type === "Identifier") return property.key.name;
						return literalKey(source, property.key);
					}
				}
			}
			break;
		}
		if (!initializer) return null;
		target = initializer;
	}
	return null;
}
function globalObject(source, initial) {
	const node = resolvedConstant(source, initial);
	return node.type === "Identifier" && [
		"globalThis",
		"window",
		"global",
		"self"
	].includes(node.name) && unshadowed(source, node);
}
function unshadowed(source, node) {
	if (node.type !== "Identifier") return false;
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (variable !== void 0 && variable.defs.length > 0) return false;
	}
	return true;
}
function nativePropertyPath(source, initial) {
	let node = resolvedConstant(source, initial);
	const seen = /* @__PURE__ */ new Set();
	const path = [];
	while (!seen.has(node)) {
		seen.add(node);
		const reference = destructuredReference(source, node);
		if (reference) {
			path.unshift(reference.property);
			if (globalObject(source, reference.object)) return path.join(".");
			node = resolvedConstant(source, reference.object);
			continue;
		}
		if (node.type === "Identifier" && unshadowed(source, node)) return [node.name, ...path].join(".");
		if (node.type !== "MemberExpression") return null;
		const property = propertyName$1(source, node);
		if (property === null) return null;
		path.unshift(property);
		if (globalObject(source, node.object)) return path.join(".");
		node = resolvedConstant(source, node.object);
	}
	return null;
}
function protectedProperties(source, initial) {
	if (globalObject(source, initial)) return replacementGlobals;
	const name = nativePropertyPath(source, initial);
	if (name === "document" || name === "Document.prototype") return documentReplacements;
	return name === "navigator" || name === "Navigator.prototype" ? navigatorReplacements : nestedReplacements.get(name ?? "");
}
function cloudflareImport(source, initial, name, specifier = "cloudflare:workers") {
	const node = resolvedConstant(source, initial);
	if (node.type !== "Identifier") return false;
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (variable === void 0 || variable.defs.length === 0) continue;
		return variable.defs.some(({ node: definition, parent }) => definition.type === "ImportSpecifier" && parent?.type === "ImportDeclaration" && parent.source.value === specifier && (definition.imported.type === "Identifier" ? definition.imported.name : definition.imported.value) === name);
	}
	return false;
}
function nativeFetchType(source, initial) {
	const pending = [initial];
	const seen = /* @__PURE__ */ new Set();
	while (pending.length > 0) {
		const node = pending.pop();
		if (!node || seen.has(node)) continue;
		seen.add(node);
		if (node.type === "TSTypeQuery") {
			const name = node.exprName;
			if (name.type === "Identifier" && nativePropertyPath(source, name) === "fetch") return true;
			if (name.type === "TSQualifiedName" && name.right.name === "fetch" && globalObject(source, name.left)) return true;
		}
		if (node.type === "TSTypeReference") {
			for (const definition of lexicalVariable(source, node.typeName)?.defs ?? []) if (definition.node.type === "TSTypeAliasDeclaration") pending.push(definition.node.typeAnnotation);
		}
	}
	return false;
}
function knockConstructor(source, initial) {
	const specifier = "@knocklabs/node";
	const node = resolvedConstant(source, initial);
	if (cloudflareImport(source, node, "Knock", specifier)) return true;
	const reference = destructuredReference(source, node);
	if (reference) return ["default", "Knock"].includes(reference.property) && namespaceImport(source, reference.object, specifier);
	if (node.type === "MemberExpression") return ["default", "Knock"].includes(propertyName$1(source, node) ?? "") && namespaceImport(source, node.object, specifier);
	return lexicalVariable(source, node)?.defs.some(({ node: definition, parent }) => definition.type === "ImportDefaultSpecifier" && parent?.type === "ImportDeclaration" && parent.source.value === specifier) ?? false;
}
const effectiveOption = (source, initial, name, ancestors = /* @__PURE__ */ new Set()) => {
	const node = resolvedConstant(source, initial);
	if (node.type !== "ObjectExpression" || ancestors.has(node)) return null;
	const seen = /* @__PURE__ */ new Set([...ancestors, node]);
	for (const property of node.properties.toReversed()) {
		if (property.type === "SpreadElement") {
			const value = effectiveOption(source, property.argument, name, seen);
			if (value !== false) return value;
			continue;
		}
		const key = !property.computed && property.key.type === "Identifier" ? property.key.name : literalKey(source, property.key);
		if (key === null) return null;
		if (key === name) return property.value;
	}
	return false;
};
function tauriMockImport(source, initial) {
	const specifier = "@tauri-apps/api/mocks";
	const node = resolvedConstant(source, initial);
	for (const name of tauriMockMethods) if (cloudflareImport(source, node, name, specifier)) return true;
	if (node.type === "MemberExpression") return tauriMockMethods.has(propertyName$1(source, node) ?? "") && namespaceImport(source, node.object, specifier);
	const reference = destructuredReference(source, node);
	return reference !== null && tauriMockMethods.has(reference.property) && namespaceImport(source, reference.object, specifier);
}
function durableParameter(source, node) {
	if (node.type !== "Identifier") return false;
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (!variable || variable.defs.length === 0) continue;
		return variable.defs.some((definition) => {
			const callback = definition.node;
			if (definition.type !== "Parameter" || callback.type !== "ArrowFunctionExpression" && callback.type !== "FunctionExpression" || !callback.params.slice(0, 2).some((parameter) => parameter.type === "Identifier" && parameter.name === node.name) || callback.parent.type !== "CallExpression") return false;
			const { callee, args } = invokedFunction(source, callback.parent);
			return args[1] === callback && cloudflareImport(source, callee, "runInDurableObject", "cloudflare:test");
		});
	}
	return false;
}
function playwrightType(source, node, names) {
	return lexicalVariable(source, node)?.identifiers.some((identifier) => {
		const annotation = identifier.typeAnnotation?.typeAnnotation;
		return annotation?.type === "TSTypeReference" && [
			"@playwright/test",
			"playwright",
			"playwright-core"
		].some((specifier) => names.some((name) => cloudflareImport(source, annotation.typeName, name, specifier)));
	}) ?? false;
}
function playwrightObject(source, initial) {
	if (playwrightType(source, initial, [
		"Page",
		"BrowserContext",
		"Browser",
		"BrowserType"
	])) return true;
	const pending = [initial];
	const seen = /* @__PURE__ */ new Set();
	while (pending.length > 0) {
		const current = pending.pop();
		if (!current) continue;
		const node = resolvedConstant(source, current);
		if (seen.has(node)) continue;
		seen.add(node);
		if (playwrightType(source, node, [
			"Page",
			"BrowserContext",
			"Browser",
			"BrowserType"
		])) return true;
		if ([
			"@playwright/test",
			"playwright",
			"playwright-core"
		].some((specifier) => [
			"chromium",
			"firefox",
			"webkit"
		].some((name) => cloudflareImport(source, node, name, specifier)))) return true;
		if (node.type === "AwaitExpression") pending.push(node.argument);
		else if (node.type === "ConditionalExpression") pending.push(node.consequent, node.alternate);
		else if (node.type === "CallExpression") {
			const { callee } = invokedFunction(source, node);
			if (callee.type === "MemberExpression" && [
				"launch",
				"launchPersistentContext",
				"connect",
				"connectOverCDP",
				"newContext",
				"newPage"
			].includes(propertyName$1(source, callee) ?? "")) pending.push(callee.object);
		}
	}
	return false;
}
function playwrightRoute(source, initial) {
	if (playwrightType(source, initial, ["Route"])) return true;
	const variable = lexicalVariable(source, resolvedConstant(source, initial));
	return variable?.defs.some((definition) => {
		const callback = definition.node;
		if (definition.type !== "Parameter" || callback.type !== "ArrowFunctionExpression" && callback.type !== "FunctionExpression" || callback.params[0]?.type !== "Identifier" || lexicalVariable(source, callback.params[0]) !== variable || callback.parent.type !== "CallExpression") return false;
		const { callee, args } = invokedFunction(source, callback.parent);
		return args[1] === callback && callee.type === "MemberExpression" && propertyName$1(source, callee) === "route" && playwrightObject(source, callee.object);
	}) ?? false;
}
function staticRouteResponse(source, initial) {
	const pending = [{
		node: initial,
		field: false
	}];
	const seenObjects = /* @__PURE__ */ new Set();
	const seenValues = /* @__PURE__ */ new Set();
	while (pending.length > 0) {
		const next = pending.pop();
		if (!next) continue;
		const node = resolvedConstant(source, next.node);
		const seen = next.field ? seenValues : seenObjects;
		if (seen.has(node)) continue;
		seen.add(node);
		if (node.type === "ConditionalExpression") {
			pending.push({
				node: node.consequent,
				field: next.field
			}, {
				node: node.alternate,
				field: next.field
			});
			continue;
		}
		if (node.type === "LogicalExpression") {
			pending.push({
				node: node.left,
				field: next.field
			}, {
				node: node.right,
				field: next.field
			});
			continue;
		}
		if (next.field && [
			"Literal",
			"TemplateLiteral",
			"ObjectExpression",
			"ArrayExpression"
		].includes(node.type)) return true;
		if (node.type !== "ObjectExpression") continue;
		for (const property of node.properties) {
			if (property.type === "SpreadElement") {
				pending.push({
					node: property.argument,
					field: false
				});
				continue;
			}
			const key = !property.computed && property.key.type === "Identifier" ? property.key.name : literalKey(source, property.key);
			if ([
				"body",
				"json",
				"status",
				"contentType"
			].includes(key ?? "")) pending.push({
				node: property.value,
				field: true
			});
		}
	}
	return false;
}
function workerBinding(source, initial) {
	let node = resolvedConstant(source, initial);
	const seen = /* @__PURE__ */ new Set();
	while (!seen.has(node)) {
		seen.add(node);
		if (cloudflareImport(source, node, "env") || durableParameter(source, node)) return true;
		const reference = destructuredReference(source, node);
		if (reference) {
			node = resolvedConstant(source, reference.object);
			continue;
		}
		if (node.type !== "MemberExpression") return false;
		node = resolvedConstant(source, node.object);
	}
	return false;
}
function containsFunction(source, initial) {
	const pending = [initial];
	const seen = /* @__PURE__ */ new Set();
	while (pending.length > 0) {
		const next = pending.pop();
		if (!next) continue;
		const node = resolvedConstant(source, next);
		if (seen.has(node)) continue;
		seen.add(node);
		if (node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression" || node.type === "FunctionDeclaration") return true;
		if (node.type === "CallExpression") {
			const callee = resolvedConstant(source, node.callee);
			if (callee.type === "MemberExpression" && propertyName$1(source, callee) === "bind") {
				const receiver = resolvedConstant(source, callee.object);
				if (receiver.type !== "ObjectExpression") pending.push(receiver);
			}
		}
		if (node.type === "ObjectExpression") for (const property of node.properties) pending.push(property.type === "SpreadElement" ? property.argument : property.value);
		if (node.type === "ConditionalExpression") pending.push(node.consequent, node.alternate);
		if (node.type === "LogicalExpression") pending.push(node.left, node.right);
		if (node.type === "SequenceExpression") {
			const result = node.expressions.at(-1);
			if (result) pending.push(result);
		}
	}
	return false;
}
function localResults(source, initial) {
	const pending = [{
		node: initial,
		path: [],
		ancestors: /* @__PURE__ */ new Set()
	}];
	const visited = /* @__PURE__ */ new Map();
	const results = [];
	while (pending.length > 0) {
		const next = pending.pop();
		if (!next) continue;
		const node = resolvedConstant(source, next.node);
		const key = JSON.stringify(next.path);
		const paths = visited.get(node) ?? /* @__PURE__ */ new Set();
		if (paths.has(key) || next.ancestors.has(node)) continue;
		paths.add(key);
		visited.set(node, paths);
		const push = (value, path = next.path) => {
			pending.push({
				node: value,
				path,
				ancestors: /* @__PURE__ */ new Set([...next.ancestors, node])
			});
		};
		const reference = destructuredReference(source, node);
		if (reference) {
			push(reference.object, [reference.property, ...next.path]);
			continue;
		}
		if (node.type === "CallExpression") {
			const { callee } = invokedFunction(source, node);
			if (callee.type === "FunctionDeclaration" || callee.type === "FunctionExpression" || callee.type === "ArrowFunctionExpression") {
				if (callee.body?.type === "BlockStatement") {
					for (const statement of callee.body.body) if (statement.type === "ReturnStatement" && statement.argument) push(statement.argument);
				} else if (callee.body) push(callee.body);
				continue;
			}
		}
		if (node.type === "MemberExpression") {
			const property = propertyName$1(source, node);
			if (property !== null) push(node.object, [property, ...next.path]);
			continue;
		}
		if (node.type === "ConditionalExpression") {
			push(node.consequent);
			push(node.alternate);
			continue;
		}
		if (node.type === "ObjectExpression" && next.path.length > 0) {
			const [property, ...rest] = next.path;
			for (const field of node.properties) if (field.type === "SpreadElement") push(field.argument);
			else if ((!field.computed && field.key.type === "Identifier" ? field.key.name : literalKey(source, field.key)) === property) push(field.value, rest);
			continue;
		}
		const variable = lexicalVariable(source, node);
		for (const definition of variable?.defs ?? []) {
			const owner = definition.node;
			if (definition.type !== "Parameter" || owner.type !== "FunctionDeclaration" || !owner.id) continue;
			const index = owner.params.findIndex((parameter) => lexicalVariable(source, parameter) === variable);
			for (const call of lexicalVariable(source, owner.id)?.references ?? []) {
				const { parent } = call.identifier;
				if (parent.type === "CallExpression" && parent.callee === call.identifier) {
					const argument = parent.arguments[index];
					if (argument && argument.type !== "SpreadElement") push(argument);
				}
			}
		}
		if (next.path.length === 0) results.push(node);
	}
	return results;
}
function honoReceiver(source, initial, filename, factories) {
	const pending = [initial];
	const seen = /* @__PURE__ */ new Set();
	while (pending.length > 0) {
		const next = pending.pop();
		if (!next) continue;
		for (const node of localResults(source, next)) {
			if (seen.has(node)) continue;
			seen.add(node);
			if (node.type === "NewExpression" && (cloudflareImport(source, node.callee, "Hono", "hono") || cloudflareImport(source, node.callee, "OpenAPIHono", "@hono/zod-openapi"))) return true;
			if (node.type === "CallExpression") {
				const { callee } = invokedFunction(source, node);
				if (factories.some(({ name, from }) => cloudflareImport(source, callee, name, from))) return true;
				if (callee.type === "CallExpression") pending.push(callee);
				else if (callee.type === "MemberExpression" && [
					"use",
					"route",
					"get",
					"post",
					"put",
					"patch",
					"delete",
					"all",
					"on",
					"basePath",
					"notFound",
					"onError"
				].includes(propertyName$1(source, callee) ?? "")) pending.push(callee.object);
			}
			if (/(?:^|\/)src\/workers\/[^/]+\/(?:tests?|__tests__)\//u.test(filename.replaceAll("\\", "/")) && lexicalVariable(source, node)?.defs.some(({ node: definition, parent }) => definition.type === "ImportDefaultSpecifier" && parent?.type === "ImportDeclaration" && /^(?:\.\.\/)+src(?:\/index(?:\.[cm]?[jt]s)?)?$/u.test(parent.source.value))) return true;
		}
	}
	return false;
}
function handwrittenBindings(source, initial) {
	const pending = [initial];
	const seen = /* @__PURE__ */ new Set();
	const objects = [];
	while (pending.length > 0) {
		const next = pending.pop();
		if (!next) continue;
		for (const node of localResults(source, next)) {
			if (seen.has(node) || node.type !== "ObjectExpression") continue;
			seen.add(node);
			for (const property of node.properties) {
				if (property.type === "SpreadElement") {
					pending.push(property.argument);
					continue;
				}
				const key = !property.computed && property.key.type === "Identifier" ? property.key.name : literalKey(source, property.key);
				if (key && /^[A-Z][A-Z0-9_]*$/u.test(key) && containsFunction(source, property.value)) {
					objects.push(node);
					break;
				}
			}
		}
	}
	return objects;
}
function definesReplacementGlobal(source, initial, properties) {
	const pending = initial ? [initial] : [];
	const visited = /* @__PURE__ */ new Set();
	while (pending.length > 0) {
		const next = pending.pop();
		const node = next ? resolvedConstant(source, next) : void 0;
		if (!node || visited.has(node)) continue;
		visited.add(node);
		if (node.type === "ConditionalExpression") pending.push(node.consequent, node.alternate);
		if (node.type === "LogicalExpression") pending.push(node.left, node.right);
		if (node.type === "SequenceExpression") {
			const result = node.expressions.at(-1);
			if (result) pending.push(result);
		}
		if (node.type !== "ObjectExpression") continue;
		for (const property of node.properties) {
			if (property.type === "SpreadElement") {
				pending.push(property.argument);
				continue;
			}
			const key = !property.computed && property.key.type === "Identifier" ? property.key.name : literalKey(source, property.key);
			if (key !== null && properties.has(key)) return true;
		}
	}
	return false;
}
function observationOptions(node) {
	return node?.type === "ObjectExpression" && node.properties.length === 1 && node.properties.some((property) => property.type === "Property" && !property.computed && (property.key.type === "Identifier" && property.key.name === "spy" || property.key.type === "Literal" && property.key.value === "spy") && property.value.type === "Literal" && property.value.value === true);
}
function invokedFunction(source, node) {
	let target = resolvedConstant(source, node.callee);
	let args = [...node.arguments];
	const visited = /* @__PURE__ */ new Set();
	while (!visited.has(target)) {
		visited.add(target);
		if (target.type === "CallExpression") {
			const bound = resolvedConstant(source, target.callee);
			if (bound.type !== "MemberExpression" || propertyName$1(source, bound) !== "bind") break;
			args.unshift(...target.arguments.slice(1));
			target = resolvedConstant(source, bound.object);
			continue;
		}
		if (nativePropertyPath(source, target) === "Reflect.apply") {
			const [fn, , list] = args;
			if (!fn) break;
			const values = list ? resolvedConstant(source, list) : null;
			args = values?.type === "ArrayExpression" ? [...values.elements] : [];
			target = resolvedConstant(source, fn);
			continue;
		}
		if (target.type !== "MemberExpression") break;
		const method = propertyName$1(source, target);
		if (method === "call") args = args.slice(1);
		else if (method === "apply") {
			const [, list] = args;
			const values = list ? resolvedConstant(source, list) : null;
			args = values?.type === "ArrayExpression" ? [...values.elements] : [];
		} else break;
		target = resolvedConstant(source, target.object);
	}
	return {
		callee: target,
		args
	};
}
function mswResponseConstructor(source, initial) {
	const node = resolvedConstant(source, initial);
	return cloudflareImport(source, node, "HttpResponse", "msw") || node.type === "MemberExpression" && propertyName$1(source, node) === "HttpResponse" && namespaceImport(source, node.object, "msw");
}
function rawResponse(source, initial, includeMsw = false) {
	const pending = [initial];
	const visited = /* @__PURE__ */ new Set();
	while (pending.length > 0) {
		const next = pending.pop();
		if (!next) continue;
		const node = resolvedConstant(source, next);
		if (visited.has(node)) continue;
		visited.add(node);
		switch (node.type) {
			case "NewExpression":
				if (nativePropertyPath(source, node.callee) === "Response" || includeMsw && mswResponseConstructor(source, node.callee)) return true;
				break;
			case "CallExpression": {
				const { callee, args } = invokedFunction(source, node);
				const path = nativePropertyPath(source, callee);
				if (path === "Promise.resolve" && args[0]) pending.push(args[0]);
				if (includeMsw && callee.type === "MemberExpression" && [
					"json",
					"text",
					"html",
					"xml",
					"arrayBuffer",
					"formData",
					"error",
					"redirect",
					"bytes"
				].includes(propertyName$1(source, callee) ?? "") && mswResponseConstructor(source, callee.object)) return true;
				if (path && [
					"Response.json",
					"Response.redirect",
					"Response.error"
				].includes(path)) return true;
				if ((callee.type === "FunctionDeclaration" || callee.type === "FunctionExpression" || callee.type === "ArrowFunctionExpression") && callee.body) pending.push(callee.body);
				break;
			}
			case "FunctionDeclaration":
			case "FunctionExpression":
			case "ArrowFunctionExpression":
				if (node.body) pending.push(node.body);
				break;
			case "BlockStatement":
				pending.push(...node.body.filter((statement) => statement.type !== "FunctionDeclaration"));
				break;
			case "ReturnStatement":
				if (node.argument) pending.push(node.argument);
				break;
			case "AwaitExpression":
				pending.push(node.argument);
				break;
			case "IfStatement":
				pending.push(node.consequent);
				if (node.alternate) pending.push(node.alternate);
				break;
			case "ConditionalExpression":
				pending.push(node.consequent, node.alternate);
				break;
			case "LogicalExpression":
				pending.push(node.left, node.right);
				break;
			case "SequenceExpression": {
				const result = node.expressions.at(-1);
				if (result) pending.push(result);
				break;
			}
			case "SwitchStatement":
				pending.push(...node.cases.flatMap((branch) => branch.consequent));
				break;
			case "TryStatement":
				pending.push(node.block);
				if (node.handler) pending.push(node.handler.body);
				if (node.finalizer) pending.push(node.finalizer);
		}
	}
	return false;
}
function rawServiceBindings(source, initial) {
	const pending = [initial];
	const visited = /* @__PURE__ */ new Set();
	while (pending.length > 0) {
		const next = pending.pop();
		if (!next) continue;
		const node = resolvedConstant(source, next);
		if (visited.has(node) || node.type !== "ObjectExpression") continue;
		visited.add(node);
		for (const property of node.properties) if (property.type === "SpreadElement") pending.push(property.argument);
		else if (rawResponse(source, property.value)) return true;
	}
	return false;
}
const noTestDoubles = defineRule({
	meta: {
		type: "problem",
		schema: [{
			type: "object",
			properties: { appFactories: {
				type: "array",
				items: {
					type: "object",
					properties: {
						name: {
							type: "string",
							minLength: 1
						},
						from: {
							type: "string",
							minLength: 1
						}
					},
					required: ["name", "from"],
					additionalProperties: false
				}
			} },
			additionalProperties: false
		}],
		docs: { description: "Keep real implementations in tests; intercept network requests with MSW and allow observation-only spies." },
		messages: { replacement: "Do not replace test dependency behavior. Use the real implementation and MSW for network responses; spies must only observe." }
	},
	create(context) {
		const source = context.sourceCode;
		const [settings] = noTestDoublesOptions.parse(context.options);
		const appFactories = settings?.appFactories ?? [];
		const testCode = /(?:^|\/)(?:__tests__|tests?|testing|test-utils)(?:\/|$)|(?:^|[/.])(?:test|spec|fixture|mock|setup|commands)(?:\.[^/]*)?$/u.test(context.filename.replaceAll("\\", "/")) || source.ast.body.some((node) => node.type === "ImportDeclaration" && /^(?:vitest(?:\/|$)|vite-plus\/test$|@jest\/globals$|node:test$)/u.test(node.source.value));
		const vitestConfig = /(?:^|\/)vitest(?:\.[\w-]+)*\.config\.[cm]?[jt]s$/u.test(context.filename.replaceAll("\\", "/"));
		const reportedBindings = /* @__PURE__ */ new Set();
		const savedMembers = [];
		const assignments = [];
		return {
			VariableDeclarator(node) {
				if (testCode && node.id.type === "Identifier" && node.init?.type === "MemberExpression") savedMembers.push(node);
				if (testCode && node.id.type === "Identifier" && node.init) {
					const annotation = node.id.typeAnnotation?.typeAnnotation;
					const implementation = resolvedConstant(source, node.init);
					if (annotation && nativeFetchType(source, annotation) && rawResponse(source, implementation, true) && !reportedBindings.has(implementation)) {
						reportedBindings.add(implementation);
						context.report({
							node: node.init,
							messageId: "replacement"
						});
					}
				}
			},
			"Program:exit"() {
				for (const assignment of assignments) {
					const replacement = resolvedConstant(source, assignment.right);
					if (assignment.left.type !== "MemberExpression" || replacement.type !== "ArrowFunctionExpression" && replacement.type !== "FunctionExpression" && replacement.type !== "FunctionDeclaration") continue;
					const property = propertyName$1(source, assignment.left);
					const { object } = assignment.left;
					if (workerBinding(source, assignment.left) || protectedProperties(source, object)?.has(property ?? "") || property?.startsWith("on") && (globalObject(source, object) || nativePropertyPath(source, object) === "document")) continue;
					if (savedMembers.some((declaration) => {
						if (declaration.id.type !== "Identifier" || !declaration.init || declaration.range[0] >= assignment.range[0] || !sameMember(source, declaration.init, assignment.left)) return false;
						const variable = lexicalVariable(source, declaration.id);
						return variable !== null && initializedOnce(variable) && !delegatesSavedMember(source, replacement, variable) && assignments.some((restore) => restore.range[0] > assignment.range[0] && restore.right.type === "Identifier" && lexicalVariable(source, restore.right) === variable && sameMember(source, restore.left, assignment.left));
					})) context.report({
						node: assignment,
						messageId: "replacement"
					});
				}
			},
			NewExpression(node) {
				if (!testCode || !knockConstructor(source, node.callee)) return;
				const [options] = node.arguments;
				if (!options || options.type === "SpreadElement") return;
				for (const value of localResults(source, options)) {
					const transport = effectiveOption(source, value, "fetch");
					if (transport !== null && transport !== false && rawResponse(source, transport, true)) {
						const implementation = resolvedConstant(source, transport);
						if (!reportedBindings.has(implementation)) {
							reportedBindings.add(implementation);
							context.report({
								node: transport,
								messageId: "replacement"
							});
						}
						break;
					}
				}
			},
			ObjectExpression(node) {
				if (node.parent.type === "CallExpression" && cloudflareImport(source, invokedFunction(source, node.parent).callee, "withEnv")) return;
				if (testCode && node.properties.some((property) => property.type === "SpreadElement" && workerBinding(source, property.argument)) && containsFunction(source, node) && !reportedBindings.has(node)) {
					reportedBindings.add(node);
					context.report({
						node,
						messageId: "replacement"
					});
				}
			},
			Property(node) {
				if (!vitestConfig) return;
				const key = !node.computed && node.key.type === "Identifier" ? node.key.name : literalKey(source, node.key);
				if (key === "outboundService" && rawResponse(source, node.value) || key === "serviceBindings" && rawServiceBindings(source, node.value)) context.report({
					node,
					messageId: "replacement"
				});
			},
			CallExpression(node) {
				const { callee, args } = invokedFunction(source, node);
				if (testCode && callee.type === "MemberExpression" && propertyName$1(source, callee) === "request" && args[2] && honoReceiver(source, callee.object, context.filename, appFactories)) {
					for (const binding of handwrittenBindings(source, args[2])) if (!reportedBindings.has(binding)) {
						reportedBindings.add(binding);
						context.report({
							node: binding,
							messageId: "replacement"
						});
					}
				}
				if (testCode && callee.type === "MemberExpression" && propertyName$1(source, callee) === "fulfill" && playwrightRoute(source, callee.object) && args[0] && staticRouteResponse(source, args[0])) context.report({
					node,
					messageId: "replacement"
				});
				const replacement = replacementMethod(source, callee);
				if (tauriMockImport(source, callee)) context.report({
					node,
					messageId: "replacement"
				});
				if (replacement !== null && (replacements.has(replacement) || frameworkReplacements.has(replacement) && !([
					"mock",
					"doMock",
					"mockObject"
				].includes(replacement) && args.length === 2 && !jestFramework(source, callee) && observationOptions(args[1] ?? void 0)) || replacement === "fn" && args[0] !== null && args[0] !== void 0 && !(args[0].type === "Identifier" && args[0].name === "undefined" && unshadowed(source, args[0])))) context.report({
					node,
					messageId: "replacement"
				});
				const mutation = nativePropertyPath(source, callee);
				if (testCode) {
					const [target] = args;
					let candidates = [];
					if (cloudflareImport(source, callee, "withEnv")) candidates = args.slice(0, 1);
					else if (target && workerBinding(source, target)) switch (mutation) {
						case "Object.assign":
							candidates = args.slice(1);
							break;
						case "Object.defineProperty":
						case "Reflect.defineProperty":
						case "Reflect.set":
							candidates = args.slice(2, 3);
							break;
						case "Object.defineProperties": candidates = args.slice(1, 2);
					}
					if (candidates.some((value) => value && containsFunction(source, value))) context.report({
						node,
						messageId: "replacement"
					});
				}
				if (testCode && mutation !== null && args[0] !== null && args[0] !== void 0) {
					const properties = protectedProperties(source, args[0]);
					if (!properties) return;
					const [, argument] = args;
					if ([
						"Object.defineProperty",
						"Reflect.defineProperty",
						"Reflect.set",
						"Reflect.deleteProperty"
					].includes(mutation) && properties.has(literalKey(source, argument ?? void 0) ?? "") || mutation === "Object.defineProperties" && definesReplacementGlobal(source, argument ?? void 0, properties) || mutation === "Object.assign" && args.slice(1).some((value) => definesReplacementGlobal(source, value ?? void 0, properties))) context.report({
						node,
						messageId: "replacement"
					});
				}
			},
			UnaryExpression(node) {
				if (testCode && node.operator === "delete" && node.argument.type === "MemberExpression" && protectedProperties(source, node.argument.object)?.has(String(propertyName$1(source, node.argument)))) context.report({
					node,
					messageId: "replacement"
				});
			},
			AssignmentExpression(node) {
				if (!testCode) return;
				if (node.operator === "=") assignments.push(node);
				const target = node.left;
				if (workerBinding(source, target) && containsFunction(source, node.right)) context.report({
					node,
					messageId: "replacement"
				});
				if (target.type === "Identifier" && replacementGlobals.has(target.name) && unshadowed(source, target) || target.type === "MemberExpression" && protectedProperties(source, target.object)?.has(String(propertyName$1(source, target)))) context.report({
					node,
					messageId: "replacement"
				});
			}
		};
	}
});
// src/rules/no-unsignaled-poll.ts
const pollSources = /* @__PURE__ */ new Set([
	"vitest",
	"vite-plus/test",
	"@playwright/test",
	"playwright/test"
]);
const spyMatchers = /^(?:toHaveBeenCalled|toHaveBeenCalledOnce|toHaveBeenCalledTimes|toHaveBeenCalledWith|toHaveBeenCalledExactlyOnceWith|toHaveBeenLastCalledWith|toHaveBeenNthCalledWith|toHaveReturned|toHaveReturnedTimes|toHaveReturnedWith|toHaveLastReturnedWith|toHaveNthReturnedWith|toHaveResolved|toHaveResolvedTimes|toHaveResolvedWith|toHaveLastResolvedWith|toHaveNthResolvedWith)$/u;
function propertyName(node) {
	return node.property.type === "Identifier" && !node.computed ? node.property.name : void 0;
}
function bindingName(source, node) {
	if (node.type !== "Identifier") return null;
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (!variable || variable.defs.length === 0) continue;
		for (const { node: definition, parent } of variable.defs) if (definition.type === "ImportSpecifier" && parent?.type === "ImportDeclaration" && pollSources.has(parent.source.value)) {
			const name = definition.imported.type === "Identifier" ? definition.imported.name : definition.imported.value;
			return name === "vitest" ? "vi" : name;
		}
		return null;
	}
	return node.name;
}
function isCall(source, node, object, property) {
	return node.type === "MemberExpression" && node.object.type === "Identifier" && bindingName(source, node.object) === object && propertyName(node) === property;
}
const path = (node) => {
	if (node.type === "ChainExpression") return path(node.expression);
	if (node.type === "Identifier") return [node.name];
	if (node.type !== "MemberExpression") return null;
	const object = path(node.object);
	return object && [...object, propertyName(node) ?? "[]"];
};
function readsRecorder(node) {
	const names = path(node);
	if (!names || names.includes("current")) return false;
	const last = names.at(-1);
	return names.includes("mock") || names.length > 1 && (last === "length" || last === "size");
}
function polledValue(callback) {
	if (callback.type !== "ArrowFunctionExpression" && callback.type !== "FunctionExpression") return null;
	if (!callback.body) return null;
	if (callback.body.type !== "BlockStatement") return callback.body;
	const [statement, ...rest] = callback.body.body;
	if (rest.length > 0) return null;
	if (statement?.type === "ReturnStatement") return statement.argument;
	return statement?.type === "ExpressionStatement" ? statement.expression : null;
}
function assertsRecorder(source, node) {
	if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") return false;
	const matcher = propertyName(node.callee) ?? "";
	const subject = node.callee.object.type === "MemberExpression" && propertyName(node.callee.object) === "not" ? node.callee.object.object : node.callee.object;
	if (subject.type !== "CallExpression" || subject.callee.type !== "Identifier" || bindingName(source, subject.callee) !== "expect") return false;
	const [target] = subject.arguments;
	if (!target || target.type === "SpreadElement") return false;
	if (readsRecorder(target)) return true;
	const names = path(target);
	return names !== null && !names.includes("current") && (spyMatchers.test(matcher) || matcher === "toHaveLength");
}
function pollsLength(node, value) {
	const parent = node.parent.type === "MemberExpression" && propertyName(node.parent) === "not" ? node.parent.parent : node.parent;
	const names = path(value);
	const matcher = parent.type === "MemberExpression" ? propertyName(parent) ?? "" : "";
	return (matcher === "toHaveLength" || spyMatchers.test(matcher)) && names !== null && !names.includes("current");
}
function conditionReadsRecorder(node) {
	const pending = [node];
	while (pending.length > 0) {
		const current = pending.pop();
		if (current === void 0) break;
		if (readsRecorder(current)) return true;
		if (current.type === "BinaryExpression" || current.type === "LogicalExpression") pending.push(current.left, current.right);
		else if (current.type === "UnaryExpression") pending.push(current.argument);
		else if (current.type === "SequenceExpression") pending.push(...current.expressions);
	}
	return false;
}
const clockCall = /^now(?:[A-Z_]|$)/u;
function isFunction$1(node) {
	return node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression" || node.type === "FunctionDeclaration";
}
function enclosedBy(node, root) {
	for (let current = node.parent; current && current !== root; current = current.parent) if (isFunction$1(current)) return false;
	return true;
}
function within(root, predicate) {
	return containsNode(root, (node) => predicate(node) && enclosedBy(node, root));
}
function readsClock(node) {
	if (node.type === "NewExpression") return node.callee.type === "Identifier" && node.callee.name === "Date" && node.arguments.length === 0;
	if (node.type !== "CallExpression") return false;
	const { callee } = node;
	if (callee.type === "Identifier") return clockCall.test(callee.name);
	return callee.type === "MemberExpression" && propertyName(callee) === "now";
}
function checksDeadline(body) {
	return within(body, (node) => (node.type === "IfStatement" || node.type === "ConditionalExpression") && within(node.test, readsClock));
}
function clockLoop(node) {
	return (node.test !== null && within(node.test, readsClock) || checksDeadline(node.body)) && within(node.body, (child) => child.type === "AwaitExpression");
}
const noUnsignaledPoll = defineRule({
	meta: {
		type: "problem",
		schema: allowlistSchema,
		docs: { description: "Disallow expect.poll, vi.waitFor and vi.waitUntil on request recorders and spy state, which race a deadline instead of awaiting a signal." },
		messages: {
			poll: "Await a signal instead of polling a request recorder or spy: resolve a Promise.withResolvers() deferred from the handler or callback that records it, then await its promise, or await the operation's own completion. A deadline-bound poll on a counter fails under CPU load, and a longer timeout only hides that.",
			clock: "Await a signal instead of looping until a clock deadline: resolve a Promise.withResolvers() deferred where the awaited state changes, subscribe to the event that announces it, or await the operation's own completion. A loop that retries until a deadline passes guesses how long real work takes and fails under CPU load.",
			stale: "This file now has {{count}} unsignaled polls; lower its no-unsignaled-poll allowlist entry for {{path}} in .oxlintrc.jsonc to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		const source = context.sourceCode;
		const violations = [];
		const loops = /* @__PURE__ */ new Set();
		const support = isTestSupportFile(context.physicalFilename);
		function loop(node) {
			if (support && clockLoop(node)) {
				violations.push(node);
				loops.add(node);
			}
		}
		return {
			WhileStatement: loop,
			DoWhileStatement: loop,
			ForStatement: loop,
			CallExpression(node) {
				const poll = isCall(source, node.callee, "expect", "poll");
				const waitUntil = isCall(source, node.callee, "vi", "waitUntil");
				if (!poll && !waitUntil && !isCall(source, node.callee, "vi", "waitFor")) return;
				const [callback] = node.arguments;
				const value = callback && polledValue(callback);
				if (!value) return;
				let unsignaled = readsRecorder(value);
				if (!unsignaled) {
					if (poll) unsignaled = pollsLength(node, value);
					else if (waitUntil) unsignaled = conditionReadsRecorder(value);
					else unsignaled = assertsRecorder(source, value);
				}
				if (unsignaled) violations.push(node);
			},
			"Program:exit"(program) {
				reportAllowed(context, program, violations, "poll", void 0, (node) => loops.has(node) ? "clock" : "poll");
			}
		};
	}
});
// src/rules/package-exports.ts
const manifestSchema$2 = z.object({ exports: z.json().optional() });
function unrestrictedSourceExports(value) {
	const pending = [value];
	const violations = /* @__PURE__ */ new Set();
	while (pending.length > 0) {
		const current = pending.pop();
		const target = z.string().safeParse(current);
		if (target.success) {
			if (/^(?:src\/)?\*(?:\.[cm]?[jt]sx?)?$/u.test(posix.normalize(target.data))) violations.add(target.data);
			continue;
		}
		const array = z.array(z.json()).safeParse(current);
		if (array.success) {
			pending.push(...array.data);
			continue;
		}
		const object = z.record(z.string(), z.json()).safeParse(current);
		if (object.success) pending.push(...Object.values(object.data));
	}
	return [...violations];
}
const claimed$1 = /* @__PURE__ */ new Map();
const packageExports = defineRule({
	meta: {
		type: "problem",
		schema: [],
		docs: { description: "Declare intentional package interfaces instead of unrestricted source exports." },
		messages: { unrestricted: "{{manifest}} exposes arbitrary implementation files through {{targets}}. Declare explicit entrypoints or named public namespaces in package.json." }
	},
	create(context) {
		const directory = packageDirectory(dirname(context.physicalFilename));
		const path = join(directory, "package.json");
		if (!existsSync(path)) return {};
		const owner = claimed$1.get(path) ?? context.physicalFilename;
		claimed$1.set(path, owner);
		if (owner !== context.physicalFilename) return {};
		const targets = unrestrictedSourceExports(manifestSchema$2.parse(JSON.parse(readFileSync(path, "utf8"))).exports);
		return { Program(node) {
			if (targets.length > 0) context.report({
				node,
				messageId: "unrestricted",
				data: {
					manifest: path,
					targets: targets.join(", ")
				}
			});
		} };
	}
});
// src/rules/package-scripts.ts
const standardNames = /* @__PURE__ */ new Set([
	"build",
	"clean",
	"deploy",
	"dev",
	"format",
	"lint",
	"lint:oxlint",
	"postinstall",
	"preinstall",
	"prepare",
	"preview",
	"release",
	"rollback",
	"start",
	"test",
	"typecheck",
	"typegen"
]);
const sourceRunner = /(?:^|[\s;&|(])(?:bun|node|tsx|ts-node)(?:\s+run)?(?:\s+-{1,2}[\w-]+(?:=\S+)?)*\s+["']?[^\s"';&|]+\.(?:[cm]?[jt]s|tsx)\b/u;
const packageScriptsOptions = z.tuple([z.object({ names: z.array(z.string()).optional() })]).or(z.tuple([]));
const manifestSchema$1 = z.object({ scripts: z.record(z.string(), z.string()).optional() });
function bespokeScripts(manifest, names = standardNames) {
	const { scripts = {} } = manifestSchema$1.parse(JSON.parse(manifest));
	return Object.entries(scripts).filter(([name, command]) => !names.has(name) || sourceRunner.test(command)).map(([name]) => name).toSorted();
}
const claimed = /* @__PURE__ */ new Map();
const packageScriptsRule = defineRule({
	meta: {
		type: "suggestion",
		schema: [{
			type: "object",
			properties: {
				...allowlistProperties,
				names: {
					type: "array",
					items: { type: "string" }
				}
			},
			additionalProperties: false
		}],
		docs: { description: "Keep package.json scripts to standard task names that call a tool, not bespoke names or TypeScript files run with bun or node." },
		messages: {
			bespoke: "{{manifest}} defines bespoke scripts: {{scripts}}. Use a standard task name ({{standard}}) that calls the framework or vendor CLI, or replace the script with that tool's native feature or a maintained GitHub Action.",
			grown: "{{manifest}} defines {{count}} bespoke scripts ({{scripts}}); its package-scripts allowlist entry permits {{allowed}}. Remove a script instead of raising the entry.",
			stale: "{{manifest}} now defines {{count}} bespoke scripts; lower its package-scripts allowlist entry from {{allowed}} to {{count}}.",
			resolved: "{{manifest}} defines no bespoke scripts; remove its package-scripts allowlist entry."
		}
	},
	create(context) {
		const filename = context.physicalFilename;
		const path = join(packageDirectory(dirname(filename)), "package.json");
		if (!existsSync(path)) return {};
		const owner = claimed.get(path) ?? filename;
		claimed.set(path, owner);
		if (owner !== filename) return {};
		const [options] = packageScriptsOptions.parse(context.options);
		const names = /* @__PURE__ */ new Set([...standardNames, ...options?.names ?? []]);
		const scripts = bespokeScripts(readFileSync(path, "utf8"), names);
		const manifest = relative(context.cwd, path);
		const [, allowed = 0] = allowances(context).find(([candidate]) => isEntryFor(context.cwd, path, candidate)) ?? [];
		const data = {
			manifest,
			scripts: scripts.join(", "),
			standard: [...names].join(", "),
			count: String(scripts.length),
			allowed: String(allowed)
		};
		return { Program(program) {
			if (scripts.length > allowed) context.report({
				node: program,
				messageId: allowed === 0 ? "bespoke" : "grown",
				data
			});
			else if (scripts.length < allowed) context.report({
				node: program,
				messageId: scripts.length === 0 ? "resolved" : "stale",
				data
			});
		} };
	}
});
// src/lib/statement-group.ts
function declaration(node) {
	return node.type === "ExportNamedDeclaration" || node.type === "ExportDefaultDeclaration" ? node.declaration : node;
}
function isImport(node) {
	return node.type === "ImportDeclaration" || node.type === "TSImportEqualsDeclaration";
}
function isAssertion(node) {
	if (node.type !== "ExpressionStatement" || node.expression.type !== "CallExpression") return false;
	let expression = node.expression.callee;
	while (expression.type === "MemberExpression" || expression.type === "CallExpression") if (expression.type === "MemberExpression") {
		if (expression.computed || expression.property.type !== "Identifier" || [
			"resolves",
			"rejects",
			"poll"
		].includes(expression.property.name)) return false;
		expression = expression.object;
	} else {
		if (expression.callee.type === "Identifier" && expression.callee.name === "expect") return true;
		expression = expression.callee;
	}
	return false;
}
function assignedObject(node) {
	if (node.type !== "ExpressionStatement" || node.expression.type !== "AssignmentExpression" || node.expression.left.type !== "MemberExpression") return;
	let { object } = node.expression.left;
	const path = [];
	while (object.type === "MemberExpression" && !object.computed && object.property.type === "Identifier") {
		path.unshift(object.property.name);
		({object} = object);
	}
	if (object.type === "Identifier" || object.type === "ThisExpression") {
		path.unshift(object.type === "Identifier" ? object.name : "this");
		return path.join(".");
	}
}
function sameStatementGroup(previous, next, source) {
	if (isImport(previous) && isImport(next)) return true;
	const previousDeclaration = declaration(previous);
	const nextDeclaration = declaration(next);
	if (previousDeclaration?.type === "TSDeclareFunction" && (nextDeclaration?.type === "TSDeclareFunction" || nextDeclaration?.type === "FunctionDeclaration") && previousDeclaration.id?.name === nextDeclaration.id?.name) return true;
	if (previous.loc.start.line !== previous.loc.end.line || next.loc.start.line !== next.loc.end.line || previous.loc.end.line === next.loc.start.line || [...source.getTokens(previous), ...source.getTokens(next)].some((token) => (token.type === "Identifier" || token.type === "Keyword") && token.value === "await")) return false;
	if (previousDeclaration?.type === "VariableDeclaration" && nextDeclaration?.type === "VariableDeclaration") return true;
	if (isAssertion(previous) && isAssertion(next)) return true;
	const object = assignedObject(previous);
	return object !== void 0 && object === assignedObject(next);
}
// src/rules/padding-between-statements.ts
const paddingBetweenStatements = defineRule({
	meta: {
		type: "layout",
		schema: [],
		fixable: "whitespace",
		docs: { description: "Require blank lines between statements outside compact declaration, assertion, assignment, import and overload groups." },
		messages: { paddingBetweenStatements: "Separate these statements with a blank line." }
	},
	create(context) {
		const source = context.sourceCode.text;
		function check(statements) {
			const relevant = statements.filter((node) => !node.type.startsWith("Svelte"));
			for (const [index, next] of relevant.entries()) {
				const previous = relevant[index - 1];
				if (previous === void 0) continue;
				if (sameStatementGroup(previous, next, context.sourceCode)) continue;
				let before = previous;
				let after = next;
				for (const comment of context.sourceCode.getCommentsBefore(next)) {
					if (comment.range[0] < previous.range[1]) continue;
					if (comment.loc.start.line === before.loc.end.line) before = comment;
					else {
						after = comment;
						break;
					}
				}
				const gap = source.slice(before.range[1], after.range[0]);
				if (after.loc.start.line > before.loc.end.line + 1 || /\S/u.test(gap)) continue;
				context.report({
					node: next,
					messageId: "paddingBetweenStatements",
					fix(fixer) {
						const lineStart = source.lastIndexOf("\n", after.range[0] - 1) + 1;
						const indentation = /^[\t ]*/u.exec(source.slice(lineStart, after.range[0]))?.[0] ?? "";
						const newline = gap.includes("\r\n") ? "\r\n" : "\n";
						return fixer.replaceTextRange([before.range[1], after.range[0]], `${newline}${newline}${indentation}`);
					}
				});
			}
		}
		return {
			Program: (node) => check(node.body),
			BlockStatement: (node) => check(node.body),
			StaticBlock: (node) => check(node.body),
			SwitchCase: (node) => check(node.consequent),
			TSModuleBlock: (node) => check(node.body),
			SvelteScriptElement: ((node) => check(node.body))
		};
	}
});
// src/rules/strict-msw.ts
const starters = /* @__PURE__ */ new Map([["setupServer", "listen"], ["setupWorker", "start"]]);
function variableOf$1(source, node, name) {
	for (let scope = source.getScope(node); scope !== null; scope = scope.upper) {
		const variable = scope.set.get(name);
		if (variable) return variable;
	}
	return null;
}
function mswFactory(source, node) {
	if (node?.type !== "CallExpression") return null;
	const { callee } = node;
	let identifier = callee.type === "Identifier" ? callee : null;
	if (callee.type === "MemberExpression" && callee.object.type === "Identifier") identifier = callee.object;
	if (!identifier) return null;
	for (const { node: definition, parent } of variableOf$1(source, identifier, identifier.name)?.defs ?? []) {
		if (parent?.type !== "ImportDeclaration" || !/^msw(?:\/|$)/u.test(parent.source.value)) continue;
		if (callee.type === "Identifier" && definition.type === "ImportSpecifier") {
			const name = definition.imported.type === "Identifier" ? definition.imported.name : definition.imported.value;
			return starters.has(name) ? name : null;
		}
		if (callee.type === "MemberExpression" && definition.type === "ImportNamespaceSpecifier") {
			let name = !callee.computed && callee.property.type === "Identifier" ? callee.property.name : null;
			if (callee.property.type === "Literal" && typeof callee.property.value === "string") name = callee.property.value;
			return name !== null && starters.has(name) ? name : null;
		}
	}
	return null;
}
function assignedValues(variable) {
	return variable.references.flatMap((reference) => reference.isWrite() && reference.writeExpr ? [reference.writeExpr] : []);
}
function serverFactory(source, node) {
	if (node.type !== "Identifier") return mswFactory(source, node);
	const variable = variableOf$1(source, node, node.name);
	if (!variable) return null;
	const factories = new Set(assignedValues(variable).flatMap((value) => {
		const factory = mswFactory(source, value);
		return factory === null ? [] : [factory];
	}));
	const [factory] = factories;
	return factories.size === 1 && factory !== void 0 ? factory : null;
}
function keyName(property) {
	if (!property.computed && property.key.type === "Identifier") return property.key.name;
	return property.key.type === "Literal" && (typeof property.key.value === "string" || typeof property.key.value === "number") ? String(property.key.value) : null;
}
const unhandledOptions = /* @__PURE__ */ new Set(["onUnhandledRequest", "onUnhandledFrame"]);
function inlineHandler(node) {
	return node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression";
}
function namedHandler(source, node) {
	if (node.type !== "Identifier") return false;
	const variable = variableOf$1(source, node, node.name);
	return variable !== null && variable.defs.length > 0 && variable.defs.every(({ type }) => type === "FunctionName" || type === "Variable") && assignedValues(variable).every((value) => inlineHandler(value)) && variable.defs.some(({ type, node: definition }) => type === "FunctionName" || definition.type === "VariableDeclarator" && definition.init !== null && inlineHandler(definition.init));
}
function strictValue(source, node) {
	return node.type === "Literal" && node.value === "error" || inlineHandler(node) || namedHandler(source, node);
}
function invalidateOptions(options) {
	for (const name of options.keys()) options.set(name, false);
}
function applyOptions(source, node, options) {
	if (node?.type !== "ObjectExpression") {
		invalidateOptions(options);
		return;
	}
	for (const property of node.properties) {
		if (property.type === "SpreadElement") {
			applyOptions(source, property.argument, options);
			continue;
		}
		const name = keyName(property);
		if (name === null) invalidateOptions(options);
		else if (unhandledOptions.has(name)) options.set(name, property.kind === "init" && strictValue(source, property.value));
	}
}
function strict(source, node) {
	const options = /* @__PURE__ */ new Map();
	applyOptions(source, node, options);
	return options.size > 0 && [...options.values()].every(Boolean);
}
const strictMsw = defineRule({
	meta: {
		type: "problem",
		schema: allowlistSchema,
		docs: { description: "Fail tests on requests that no MSW handler covers instead of letting them reach the network." },
		messages: {
			lenient: "Start MSW with { onUnhandledFrame: \"error\" } (msw 3) or { onUnhandledRequest: \"error\" } (msw 2). Add a handler for every request the test makes, with passthrough() for local origins the test owns.",
			stale: "This file now has {{count}} lenient MSW starts; lower its strict-msw allowlist entry for {{path}} in .oxlintrc.jsonc to {{count}}, or remove the entry at 0."
		}
	},
	create(context) {
		const source = context.sourceCode;
		const lenientStarts = [];
		return {
			CallExpression(node) {
				const { callee } = node;
				if (callee.type !== "MemberExpression" || callee.computed || callee.property.type !== "Identifier") return;
				const factory = serverFactory(source, callee.object);
				if (factory !== null && starters.get(factory) === callee.property.name && !strict(source, node.arguments[0])) lenientStarts.push(node);
			},
			"Program:exit"(program) {
				reportAllowed(context, program, lenientStarts, "lenient");
			}
		};
	}
});
// src/rules/test-file-names.ts
const extension = String.raw`\.[cm]?[jt]sx?$`;
const misnamedTest = new RegExp(String.raw`\.(?:spec|specs|tests)${extension}`, "u");
const fixtureWord = new RegExp(String.raw`(?:^|[-_.])fixtures?${extension}`, "u");
const namedFixture = new RegExp(String.raw`.\.fixture${extension}`, "u");
const misnamedHelper = new RegExp(String.raw`\.(?:test-helpers?|test-util|testutils?|test-utilities|helpers?|mocks?|stubs?|harness)${extension}`, "u");
const testDirectories$1 = /* @__PURE__ */ new Set(["tests", "__tests__"]);
function nameKind(name) {
	if (misnamedTest.test(name)) return "test";
	if (fixtureWord.test(name) && !namedFixture.test(name)) return "fixture";
	return misnamedHelper.test(name) ? "helper" : void 0;
}
const testFileNames = defineRule({
	meta: {
		type: "suggestion",
		schema: [],
		docs: { description: "Name tests, fixtures and test helpers with the repository's suffixes." },
		messages: {
			test: "Name test files <subject>.test.ts, adding a runtime infix such as .browser.test.tsx when a Vitest project needs one.",
			fixture: "Name test data <subject>.fixture.ts.",
			helper: "Name test helpers, harnesses and mocks <subject>.test-utils.ts.",
			directory: "Put tests in a test directory, not {{directory}}."
		}
	},
	create(context) {
		return { Program(node) {
			const filename = context.physicalFilename;
			const directory = dirname(filename);
			const messageId = nameKind(basename(filename));
			const misplaced = relative(packageDirectory(directory), directory).split(sep).find((part) => testDirectories$1.has(part));
			if (messageId) context.report({
				node,
				messageId
			});
			if (misplaced) context.report({
				node,
				messageId: "directory",
				data: { directory: misplaced }
			});
		} };
	}
});
const pathCalls = /* @__PURE__ */ new Set([
	"resolve",
	"join",
	"dirname"
]);
const passThroughCalls = /* @__PURE__ */ new Set([
	"trim",
	"trimEnd",
	"toString",
	"String"
]);
const argvCalls = /* @__PURE__ */ new Set([
	"execFile",
	"execFileSync",
	"spawn",
	"spawnSync",
	"execa",
	"execaSync"
]);
const shellCalls = /* @__PURE__ */ new Set(["exec", "execSync"]);
function callName(callee) {
	if (callee.type === "Identifier") return callee.name;
	if (callee.type === "MemberExpression" && !callee.computed && callee.property.type === "Identifier") return callee.property.name;
}
function constInitializer(source, node) {
	if (node.type !== "Identifier") return;
	for (let scope = source.getScope(node); scope; scope = scope.upper) {
		const variable = scope.set.get(node.name);
		if (!variable) continue;
		const [definition] = variable.defs;
		if (variable.defs.length !== 1 || definition?.node.type !== "VariableDeclarator" || definition.node.id.type !== "Identifier" || variable.references.some((reference) => reference.isWrite() && !reference.init)) return;
		return definition.node.init ?? void 0;
	}
}
function isImportMeta(node) {
	return node.type === "MetaProperty" && node.meta.name === "import" && node.property.name === "meta";
}
function argumentValues(nodes, context, seen) {
	return nodes.map((node) => node.type === "SpreadElement" ? void 0 : evaluate(node, context, seen));
}
function commandArguments(node, context, seen = /* @__PURE__ */ new Set()) {
	const name = callName(node.callee);
	const [first, second, third] = node.arguments;
	if (name !== void 0 && shellCalls.has(name) && first) {
		const command = evaluate(first, context, seen);
		return command === void 0 ? void 0 : {
			argv: command.trim().split(/\s+/u),
			options: second
		};
	}
	if ((name === "spawn" || name === "spawnSync") && node.callee.type === "MemberExpression" && node.callee.object.type === "Identifier" && node.callee.object.name === "Bun" && first?.type === "ArrayExpression") return {
		argv: argumentValues(first.elements.filter((element) => element !== null), context, seen).map((value) => value ?? "∗"),
		options: second
	};
	if (name === void 0 || !argvCalls.has(name) || !first) return;
	const executable = evaluate(first, context, seen);
	if (executable === void 0) return;
	if (second?.type !== "ArrayExpression") return {
		argv: [executable],
		options: second
	};
	return {
		argv: [executable, ...argumentValues(second.elements.filter((element) => element !== null), context, seen).map((value) => value ?? "∗")],
		options: third
	};
}
function isRepositoryRoot(argv) {
	return argv[0] === "git" && argv.includes("rev-parse") && argv.includes("--show-toplevel");
}
function resolveValues(values, base) {
	let current = values[0] === void 0 ? void 0 : base;
	for (const value of values) if (value !== void 0 && isAbsolute(value)) current = value;
	else if (current !== void 0) current = resolve(current, value ?? "∗");
	return current;
}
function urlValue(node, context, seen) {
	const [relative, base] = argumentValues(node.arguments, context, seen);
	if (relative === void 0) return;
	try {
		return new URL(relative, base).href;
	} catch (error) {
		if (error instanceof TypeError) return;
		throw error;
	}
}
function pathFromUrl(value) {
	if (value === void 0 || !value.startsWith("file:")) return value;
	try {
		return fileURLToPath(value);
	} catch (error) {
		if (error instanceof TypeError) return;
		throw error;
	}
}
function memberValue(node, context, seen) {
	if (node.computed || node.property.type !== "Identifier") return;
	const property = node.property.name;
	if (isImportMeta(node.object)) {
		if (property === "dirname" || property === "dir") return dirname(context.filename);
		if (property === "filename" || property === "path") return context.filename;
		return property === "url" ? pathToFileURL(context.filename).href : void 0;
	}
	if (property === "pathname") return pathFromUrl(evaluate(node.object, context, seen));
	return property === "href" ? evaluate(node.object, context, seen) : void 0;
}
function callValue(node, context, seen) {
	const name = callName(node.callee);
	if (name === void 0) return;
	if (name === "cwd" && node.callee.type === "MemberExpression" && node.callee.object.type === "Identifier" && node.callee.object.name === "process") return context.packageDirectory;
	if (passThroughCalls.has(name)) {
		const [target] = node.arguments;
		if (name === "String" && target) return evaluate(target, context, seen);
		return node.callee.type === "MemberExpression" ? evaluate(node.callee.object, context, seen) : void 0;
	}
	if (name === "fileURLToPath") {
		const [target] = node.arguments;
		return target ? pathFromUrl(evaluate(target, context, seen)) : void 0;
	}
	if (pathCalls.has(name)) {
		const values = argumentValues(node.arguments, context, seen);
		if (name === "dirname") return values[0] === void 0 ? void 0 : dirname(values[0]);
		if (name === "join") return values[0] === void 0 ? void 0 : join(...values.map((value) => value ?? "∗"));
		return resolveValues(values, context.packageDirectory);
	}
	const command = commandArguments(node, context, seen);
	return command && isRepositoryRoot(command.argv) ? context.root : void 0;
}
const evaluate = (node, context, seen = /* @__PURE__ */ new Set()) => {
	if (seen.has(node)) return;
	seen.add(node);
	try {
		if (node.type === "TSAsExpression" || node.type === "TSNonNullExpression" || node.type === "TSSatisfiesExpression" || node.type === "ParenthesizedExpression") return evaluate(node.expression, context, seen);
		switch (node.type) {
			case "Literal": {
				const value = z.string().safeParse(node.value);
				return value.success ? value.data : void 0;
			}
			case "TemplateLiteral": return node.quasis.map((quasi, index) => {
				const expression = node.expressions[index];
				return `${quasi.value.cooked ?? quasi.value.raw}${expression ? evaluate(expression, context, seen) ?? "∗" : ""}`;
			}).join("");
			case "Identifier": {
				const bound = context.bindings?.get(node.name);
				if (bound) return evaluate(bound, {
					...context,
					bindings: new Map([...context.bindings ?? []].filter(([name]) => name !== node.name))
				}, seen);
				if (node.name === "__dirname") return dirname(context.filename);
				if (node.name === "__filename") return context.filename;
				const initializer = constInitializer(context.source, node);
				return initializer ? evaluate(initializer, context, seen) : void 0;
			}
			case "MemberExpression": return memberValue(node, context, seen);
			case "NewExpression": return callName(node.callee) === "URL" ? urlValue(node, context, seen) : void 0;
			case "CallExpression": return callValue(node, context, seen);
			case "AwaitExpression": return evaluate(node.argument, context, seen);
			default: return;
		}
	} finally {
		seen.delete(node);
	}
};
// src/test-inputs/coverage.ts
const otherRunner = /\.(?:contract\.test|e2e)\.[cm]?[jt]sx?$/u;
function display(path) {
	return path.replaceAll("∗", "*");
}
function staticPrefix(glob) {
	const parts = glob.split("/");
	const wildcard = parts.findIndex((part) => /[*?[{]/u.test(part));
	return (wildcard === -1 ? parts : parts.slice(0, wildcard)).join("/");
}
function covered({ path, tree }, globs, dependencies) {
	if (dependencies.some((dependency) => path === dependency || path.startsWith(`${dependency}/`) || !tree && dependency.startsWith(`${path}/`))) return true;
	return globs.some((glob) => {
		if (tree) return matchesGlob(`${path}/∗`, glob) && matchesGlob(`${path}/∗/∗`, glob);
		const prefix = staticPrefix(glob).split("/");
		const parts = path.split("/");
		return matchesGlob(path, glob) || matchesGlob(`${path}/∗`, glob) || prefix.length >= parts.length && matchesGlob(prefix.slice(0, parts.length).join("/"), display(path));
	});
}
function suggestion({ path, tree }, root) {
	const absolute = join(root, path);
	return display(tree || existsSync(absolute) && statSync(absolute).isDirectory() ? `${path}/**` : path);
}
const contractOnly = /* @__PURE__ */ new Map();
const packageSources = /* @__PURE__ */ new Map();
function sources(directory) {
	const cached = packageSources.get(directory);
	if (cached !== void 0) return cached;
	const result = globSync("**/*.{ts,tsx,mts,cts,js,mjs}", {
		cwd: directory,
		withFileTypes: true,
		exclude: (entry) => entry.name === "node_modules"
	}).filter((entry) => entry.isFile()).map((entry) => {
		const path = join(entry.parentPath, entry.name);
		return {
			path,
			text: readFileSync(path, "utf8")
		};
	});
	packageSources.set(directory, result);
	return result;
}
function onlyContractImporters(filename, directory) {
	const cached = contractOnly.get(filename);
	if (cached !== void 0) return cached;
	const name = basename(filename).replace(/\.[cm]?[jt]sx?$/u, "");
	const importers = sources(directory).filter(({ path, text }) => path !== filename && text.includes(name)).map(({ path }) => path);
	const result = importers.length > 0 && importers.every((entry) => otherRunner.test(entry));
	contractOnly.set(filename, result);
	return result;
}
const ignoredPrefixes = /* @__PURE__ */ new Map();
function ignored(path, root) {
	const prefix = staticPrefix(display(path));
	if (prefix === "") return false;
	const key = `${root}\0${prefix}`;
	const cached = ignoredPrefixes.get(key);
	if (cached !== void 0) return cached;
	const result = spawnSync("git", [
		"check-ignore",
		"--quiet",
		"--no-index",
		prefix
	], { cwd: root }).status === 0;
	ignoredPrefixes.set(key, result);
	return result;
}
function excused(read, globs, dependencies, root) {
	return covered(read, globs, dependencies) || ignored(read.path, root);
}
// src/test-inputs/git-scans.ts
const scans = /* @__PURE__ */ new Set(["grep", "ls-files"]);
const grepValueOptions = /* @__PURE__ */ new Set([
	"-e",
	"-f",
	"-m",
	"-A",
	"-B",
	"-C"
]);
function cleanPathspec(pathspec) {
	const magic = /^:\((?<magic>glob|literal|icase)\)/u.exec(pathspec)?.groups?.["magic"];
	const plain = pathspec.slice(magic === void 0 ? 0 : magic.length + 3);
	if (magic !== void 0 || !plain.includes("*")) return plain;
	const parts = plain.split("/");
	const wildcard = parts.findIndex((part) => part.includes("*"));
	if (parts[wildcard] === "**") return plain;
	return [
		...parts.slice(0, wildcard),
		"**",
		...parts.slice(wildcard)
	].join("/");
}
function scanPathspecs(argv) {
	const command = argv.findIndex((argument) => scans.has(argument));
	if (command === -1) return;
	const rest = argv.slice(command + 1);
	const separator = rest.indexOf("--");
	if (separator !== -1) return rest.slice(separator + 1);
	const positional = [];
	let pattern = argv[command] === "grep";
	for (let index = 0; index < rest.length; index += 1) {
		const argument = rest[index] ?? "";
		if (grepValueOptions.has(argument)) {
			pattern &&= argument !== "-e" && argument !== "-f";
			index += 1;
		} else if (!argument.startsWith("-")) positional.push(argument);
	}
	return pattern ? positional.slice(1) : positional;
}
function optionsCwd(options, context) {
	if (options?.type !== "ObjectExpression") return context.packageDirectory;
	for (const property of options.properties) if (property.type === "Property" && !property.computed && property.key.type === "Identifier" && property.key.name === "cwd") return evaluate(property.value, context);
	return context.packageDirectory;
}
function scanReads(node, argv, cwd) {
	if (argv[0] !== "git" || cwd === void 0) return [];
	const global = argv.indexOf("-C");
	const base = global !== -1 && argv[global + 1] !== void 0 ? resolve(cwd, argv[global + 1] ?? "") : cwd;
	const pathspecs = scanPathspecs(argv);
	if (pathspecs === void 0) return [];
	return (pathspecs.length > 0 ? pathspecs : ["."]).filter((pathspec) => !/^:[!^]/u.test(pathspec)).map((pathspec) => cleanPathspec(pathspec)).map((pathspec) => ({
		node,
		path: resolve(base, pathspec),
		tree: !pathspec.includes("*")
	}));
}
// src/test-inputs/iteration.ts
const iterators = /* @__PURE__ */ new Set([
	"every",
	"filter",
	"find",
	"flatMap",
	"forEach",
	"map",
	"some"
]);
const maxBindings = 64;
function variableOf(source, node, name) {
	for (let scope = source.getScope(node); scope; scope = scope.upper) {
		const variable = scope.set.get(name);
		if (variable) return variable;
	}
}
function unwrap(node) {
	let value = node;
	while (value.type === "TSAsExpression" || value.type === "TSSatisfiesExpression" || value.type === "TSNonNullExpression") value = value.expression;
	return value;
}
function constArray(source, node) {
	let value = unwrap(node);
	for (let depth = 0; value.type === "Identifier" && depth < 8; depth += 1) {
		const variable = variableOf(source, value, value.name);
		const [definition] = variable?.defs ?? [];
		if (variable?.defs.length !== 1 || definition?.node.type !== "VariableDeclarator" || definition.parent?.type !== "VariableDeclaration" || definition.parent.kind !== "const" || !definition.node.init) return;
		value = unwrap(definition.node.init);
	}
	return value.type === "ArrayExpression" ? value : void 0;
}
function literalElements(source, node) {
	const array = constArray(source, node);
	if (!array) return;
	const elements = array.elements.flatMap((element) => element?.type === "Literal" || element?.type === "TemplateLiteral" ? [element] : []);
	return elements.length === array.elements.length ? elements : void 0;
}
function loopElements(source, definition) {
	const declaration = definition.parent;
	const loop = declaration?.parent;
	return loop?.type === "ForOfStatement" && loop.left === declaration ? literalElements(source, loop.right) : void 0;
}
function callbackElements(source, definition, name) {
	const callback = definition.node;
	const call = callback.parent;
	if (callback.type !== "ArrowFunctionExpression" && callback.type !== "FunctionExpression" || call?.type !== "CallExpression" || call.arguments[0] !== callback || callback.params[0]?.type !== "Identifier" || callback.params[0].name !== name || call.callee.type !== "MemberExpression" || call.callee.computed || call.callee.property.type !== "Identifier" || !iterators.has(call.callee.property.name)) return;
	return literalElements(source, call.callee.object);
}
function elementsOf(source, identifier) {
	const variable = variableOf(source, identifier.node, identifier.name);
	const [definition] = variable?.defs ?? [];
	if (variable?.defs.length !== 1 || !definition) return;
	if (definition.type === "Variable") return loopElements(source, definition);
	return definition.type === "Parameter" ? callbackElements(source, definition, identifier.name) : void 0;
}
function iterationBindings(source, node, references) {
	const bindings = [/* @__PURE__ */ new Map()];
	const inside = references.filter((reference) => reference.start >= node.start && reference.end <= node.end);
	for (const identifier of new Map(inside.map((reference) => [reference.name, reference])).values()) {
		const elements = elementsOf(source, identifier);
		if (!elements) continue;
		const expanded = bindings.flatMap((binding) => elements.map((element) => new Map(binding).set(identifier.name, element)));
		if (expanded.length > maxBindings) return [];
		bindings.splice(0, bindings.length, ...expanded);
	}
	return bindings.length === 1 && bindings[0]?.size === 0 ? [] : bindings;
}
// src/test-inputs/read-calls.ts
const fileReads = /* @__PURE__ */ new Set([
	"access",
	"accessSync",
	"copyFile",
	"copyFileSync",
	"cp",
	"cpSync",
	"createReadStream",
	"existsSync",
	"glob",
	"globSync",
	"lstat",
	"lstatSync",
	"opendir",
	"opendirSync",
	"readFile",
	"readFileSync",
	"readdir",
	"readdirSync",
	"stat",
	"statSync"
]);
const pathProducers = /* @__PURE__ */ new Set([
	"resolve",
	"join",
	"dirname",
	"fileURLToPath",
	"URL",
	"String",
	"trim",
	"trimEnd",
	"toString"
]);
const consumingParents = /* @__PURE__ */ new Set([
	"TSAsExpression",
	"TSNonNullExpression",
	"TSSatisfiesExpression",
	"ParenthesizedExpression",
	"AwaitExpression",
	"TemplateLiteral"
]);
const memberProducers = /* @__PURE__ */ new Set([
	"pathname",
	"href",
	"trim",
	"trimEnd",
	"toString"
]);
const writes = /* @__PURE__ */ new Set([
	"appendFile",
	"appendFileSync",
	"mkdir",
	"mkdirSync",
	"mkdtemp",
	"mkdtempSync",
	"rm",
	"rmSync",
	"writeFile",
	"writeFileSync"
]);
// src/test-inputs/syntax.ts
function isProducer(node) {
	const { parent } = node;
	if (!parent) return false;
	if (consumingParents.has(parent.type)) return true;
	if (parent.type === "MemberExpression") return parent.object === node && !parent.computed && parent.property.type === "Identifier" && memberProducers.has(parent.property.name);
	if (parent.type === "CallExpression" || parent.type === "NewExpression") {
		const name = callName(parent.callee);
		return name !== void 0 && pathProducers.has(name) && parent.arguments.some((argument) => argument === node);
	}
	return false;
}
function functionName(node) {
	if (node.type === "FunctionDeclaration") return node.id?.name;
	const { parent } = node;
	return parent.type === "VariableDeclarator" && parent.id.type === "Identifier" ? parent.id.name : void 0;
}
function enclosingHelper(node) {
	for (let current = node.parent; current; current = current.parent) if (current.type === "ArrowFunctionExpression" || current.type === "FunctionExpression" || current.type === "FunctionDeclaration") return functionName(current) === void 0 ? void 0 : current;
}
function isWrite(node) {
	const { parent } = node;
	if (parent?.type !== "CallExpression" || parent.arguments[0] !== node) return false;
	const name = callName(parent.callee);
	return name !== void 0 && writes.has(name);
}
// src/test-inputs/test-scope.ts
const testModule = /\.(?:test|fixture|test-utils)\.[cm]?[jt]sx?$/u;
const testFile = /\.test\.[cm]?[jt]sx?$/u;
const vitestConfig = /^vitest(?:\.[\w-]+)*\.config\.[cm]?[jt]s$/u;
const testDirectories = /* @__PURE__ */ new Set([
	"test",
	"tests",
	"__tests__"
]);
function repositoryRoot(directory) {
	for (let current = directory;; current = dirname(current)) {
		if (existsSync(join(current, ".git"))) return current;
		if (dirname(current) === current) return;
	}
}
function inScope(filename, directory) {
	if (otherRunner.test(filename)) return false;
	return testModule.test(filename) || vitestConfig.test(basename(filename)) || relative(directory, dirname(filename)).split(sep).some((part) => testDirectories.has(part));
}
// src/test-inputs/turbo-inputs.ts
const turboSchema = z.object({
	extends: z.array(z.string()).optional(),
	tasks: z.record(z.string(), z.object({ inputs: z.array(z.string()).optional() })).optional()
});
const manifestSchema = z.object({
	name: z.string().optional(),
	dependencies: z.record(z.string(), z.string()).optional(),
	devDependencies: z.record(z.string(), z.string()).optional(),
	optionalDependencies: z.record(z.string(), z.string()).optional(),
	scripts: z.record(z.string(), z.string()).optional(),
	workspaces: z.array(z.string()).or(z.object({ packages: z.array(z.string()) })).optional()
});
const extendsMarker = "$TURBO_EXTENDS$";
const rootMarker = "$TURBO_ROOT$/";
const declared = /* @__PURE__ */ new Map();
const closures = /* @__PURE__ */ new Map();
const workspaces = /* @__PURE__ */ new Map();
function readJson(path) {
	return existsSync(path) ? parse$1(readFileSync(path, "utf8")) : void 0;
}
function manifest(directory) {
	return manifestSchema.parse(readJson(join(directory, "package.json")) ?? {});
}
function workspaceDirectories(root) {
	const cached = workspaces.get(root);
	if (cached) return cached;
	const { workspaces: patterns = [] } = manifest(root);
	const directories = /* @__PURE__ */ new Map();
	for (const pattern of Array.isArray(patterns) ? patterns : patterns.packages) for (const path of globSync(`${pattern}/package.json`, { cwd: root })) {
		const directory = dirname(join(root, path));
		const { name } = manifest(directory);
		if (name !== void 0) directories.set(name, directory);
	}
	workspaces.set(root, directories);
	return directories;
}
function taskInputs(path, task) {
	return turboSchema.parse(readJson(path) ?? {}).tasks?.[task]?.inputs;
}
function repositoryGlobs(inputs, directory, root) {
	return inputs.flatMap((input) => {
		if (input.startsWith("$TURBO_") && !input.startsWith(rootMarker)) return [];
		if (input.startsWith("!")) return [];
		return input.startsWith(rootMarker) ? [input.slice(13)] : [relative(root, resolve(directory, input))];
	});
}
function layer(inherited, inputs, directory, root) {
	if (inputs === void 0) return inherited;
	const globs = repositoryGlobs(inputs, directory, root);
	return inputs.includes(extendsMarker) ? [...inherited, ...globs] : globs;
}
function testTaskInputs(directory, root) {
	const cached = declared.get(directory);
	if (cached) return cached;
	const rootConfig = join(root, "turbo.json");
	const { name } = manifest(directory);
	let inputs = layer([], taskInputs(rootConfig, name === void 0 ? "test" : `${name}#test`) ?? taskInputs(rootConfig, "test"), root, root);
	const config = join(directory, "turbo.json");
	const extended = turboSchema.parse(readJson(config) ?? {}).extends ?? [];
	for (const parent of extended.filter((entry) => entry !== "//")) {
		const parentDirectory = workspaceDirectories(root).get(parent);
		if (parentDirectory !== void 0) inputs = layer(inputs, taskInputs(join(parentDirectory, "turbo.json"), "test"), directory, root);
	}
	inputs = layer(inputs, taskInputs(config, "test"), directory, root);
	declared.set(directory, inputs);
	return inputs;
}
function dependencyDirectories(directory, root) {
	const cached = closures.get(directory);
	if (cached) return cached;
	const directories = workspaceDirectories(root);
	const visited = /* @__PURE__ */ new Set();
	const pending = [directory];
	while (pending.length > 0) {
		const current = manifest(pending.pop() ?? root);
		for (const [name, version] of Object.entries({
			...current.dependencies,
			...current.devDependencies,
			...current.optionalDependencies
		})) {
			const dependency = directories.get(name);
			if (version.startsWith("workspace:") && dependency !== void 0 && !visited.has(dependency)) {
				visited.add(dependency);
				pending.push(dependency);
			}
		}
	}
	const result = [...visited].map((dependency) => relative(root, dependency));
	closures.set(directory, result);
	return result;
}
// src/test-inputs/declared-inputs.ts
const declaredTestInputs = defineRule({
	meta: {
		type: "problem",
		schema: allowlistSchema,
		docs: { description: "Keep package tests to their own package's files: a read outside the package is invisible to Vitest --changed and widens the package's Turbo inputs. Allowlisted files must still declare each read as a Turbo test input." },
		messages: {
			outside: "This test reads {{path}}, outside {{package}}. Package tests read only their own package: move a repository check into a root *.contract.test.ts, import another package's files through its exports, or keep the fixture inside {{package}}.",
			stale: "{{path}} now makes {{count}} out-of-package reads; lower its declared-test-inputs allowlist entry to {{count}}, or remove it at 0.",
			undeclared: "This test reads {{path}}, outside {{package}}, but the package's test task does not declare it, so the Turbo cache and PR CI skip this test when that file changes and the merge queue is the first run to fail. Add \"$TURBO_ROOT$/{{input}}\" to tasks.test.inputs after \"$TURBO_EXTENDS$\" in {{package}}/turbo.json."
		}
	},
	create(context) {
		const filename = canonicalPath(context.physicalFilename);
		const directory = packageDirectory(dirname(filename));
		const root = repositoryRoot(directory);
		if (root === void 0 || root === directory || manifest(directory).scripts?.["test"] === void 0 || !inScope(filename, directory)) return allowedCount(context) > 0 ? { Program(node) {
			reportStale(node, 0);
		} } : {};
		const pathContext = {
			filename,
			packageDirectory: directory,
			root,
			source: context.sourceCode
		};
		const reads = [];
		const references = [];
		const calls = [];
		const helperValues = [];
		function value(node) {
			if (isProducer(node) || isWrite(node)) return;
			const path = pathFromUrl(evaluate(node, pathContext));
			if (path === void 0) return;
			const helper = path.includes("∗") ? enclosingHelper(node) : void 0;
			if (helper) helperValues.push({
				node,
				helper
			});
			else reads.push({
				node,
				path,
				tree: false
			});
		}
		function reportStale(node, count) {
			context.report({
				node,
				messageId: "stale",
				data: {
					path: relative(root ?? "", filename).split(sep).join("/"),
					count: String(count)
				}
			});
		}
		function expand(read) {
			const { node, path } = read;
			const expanded = path.includes("∗") ? iterationBindings(context.sourceCode, node, references).flatMap((bindings) => {
				const bound = pathFromUrl(evaluate(node, {
					...pathContext,
					bindings
				}));
				return bound === void 0 ? [] : [{
					...read,
					path: bound
				}];
			}) : [];
			return expanded.length > 0 ? expanded : [read];
		}
		function instantiate(node, helper) {
			const name = functionName(helper);
			const parameters = helper.params.flatMap((parameter) => parameter.type === "Identifier" ? [parameter.name] : []);
			const instances = calls.filter((call) => call.callee.type === "Identifier" && call.callee.name === name);
			if (instances.length === 0) {
				const path = pathFromUrl(evaluate(node, pathContext));
				return path === void 0 ? [] : [{
					node,
					path,
					tree: false
				}];
			}
			return instances.flatMap((call) => {
				const iterations = iterationBindings(context.sourceCode, call, references);
				return (iterations.length > 0 ? iterations : [/* @__PURE__ */ new Map()]).flatMap((iteration) => {
					const path = pathFromUrl(evaluate(node, {
						...pathContext,
						bindings: new Map([...iteration, ...parameters.flatMap((parameter, index) => {
							const argument = call.arguments[index];
							if (!argument) return [];
							return [[parameter, (argument.type === "Identifier" ? iteration.get(argument.name) : void 0) ?? argument]];
						})])
					}));
					return path === void 0 ? [] : [{
						node: call,
						path,
						tree: false
					}];
				});
			});
		}
		function external(read) {
			if (!isAbsolute(read.path)) return;
			const fromRoot = relative(root ?? "", read.path);
			const toPackage = relative(read.path, directory);
			if (fromRoot.startsWith("..") || !relative(directory, read.path).startsWith("..") || !toPackage.startsWith("..") && !read.tree || fromRoot.split(sep).includes("node_modules") || fromRoot.split(sep)[0]?.includes("∗")) return;
			return {
				...read,
				path: fromRoot.split(sep).join("/")
			};
		}
		return {
			Identifier(node) {
				const { parent } = node;
				if (parent.type === "MemberExpression" && parent.property === node && !parent.computed || parent.type === "Property" && parent.key === node && !parent.computed) return;
				references.push({
					node,
					name: node.name,
					start: node.start,
					end: node.end
				});
			},
			CallExpression(node) {
				const name = callName(node.callee);
				calls.push(node);
				if (name !== void 0 && pathProducers.has(name)) value(node);
				const [first] = node.arguments;
				if (first && (first.type === "Literal" || first.type === "TemplateLiteral") && (name !== void 0 && fileReads.has(name) || name === "file" && node.callee.type === "MemberExpression" && node.callee.object.type === "Identifier" && node.callee.object.name === "Bun")) {
					const path = evaluate(first, pathContext);
					const cwd = name === "glob" || name === "globSync" ? optionsCwd(node.arguments[1], pathContext) : directory;
					if (path !== void 0 && cwd !== void 0) reads.push({
						node: first,
						path: resolve(cwd, path),
						tree: false
					});
				}
				const command = commandArguments(node, pathContext);
				if (command) reads.push(...scanReads(node, command.argv, optionsCwd(command.options, pathContext)));
			},
			NewExpression(node) {
				if (callName(node.callee) === "URL") value(node);
			},
			MemberExpression(node) {
				if (!node.computed && node.property.type === "Identifier" && (node.property.name === "pathname" || node.property.name === "href")) value(node);
			},
			TemplateLiteral(node) {
				if (node.expressions.length > 0) value(node);
			},
			TaggedTemplateExpression(node) {
				if (node.tag.type !== "Identifier" || node.tag.name !== "$") return;
				const command = evaluate(node.quasi, pathContext);
				const { parent } = node;
				const cwdCall = parent.type === "MemberExpression" && parent.property.type === "Identifier" && parent.property.name === "cwd" && parent.parent.type === "CallExpression" ? parent.parent.arguments[0] : void 0;
				if (command !== void 0) reads.push(...scanReads(node, command.trim().split(/\s+/u), cwdCall ? evaluate(cwdCall, pathContext) : directory));
			},
			"Program:exit"() {
				if (!testFile.test(filename) && !vitestConfig.test(basename(filename)) && reads.length + helperValues.length > 0 && onlyContractImporters(filename, directory)) {
					if (allowedCount(context) > 0) reportStale(context.sourceCode.ast, 0);
					return;
				}
				const outside = [...reads.flatMap((read) => expand(read)), ...helperValues.flatMap(({ node, helper }) => instantiate(node, helper))].flatMap((candidate) => {
					const read = external(candidate);
					return read && !excused(read, [], [], root) ? [read] : [];
				});
				const paths = /* @__PURE__ */ new Map();
				for (const read of outside) paths.set(read.node, (paths.get(read.node) ?? /* @__PURE__ */ new Set()).add(display(read.path)));
				const count = [...paths.values()].reduce((total, nodePaths) => total + nodePaths.size, 0);
				const allowed = allowedCount(context);
				if (count < allowed) {
					reportStale(context.sourceCode.ast, count);
					return;
				}
				if (count > allowed) {
					for (const [node, nodePaths] of paths) context.report({
						node,
						messageId: "outside",
						data: {
							path: [...nodePaths].join(", "),
							package: relative(root, directory)
						}
					});
					return;
				}
				if (count === 0) return;
				const globs = testTaskInputs(directory, root);
				const dependencies = dependencyDirectories(directory, root);
				const reported = /* @__PURE__ */ new Set();
				for (const read of outside) {
					const key = `${read.node.start}:${read.path}`;
					if (reported.has(key) || excused(read, globs, dependencies, root)) continue;
					reported.add(key);
					context.report({
						node: read.node,
						messageId: "undeclared",
						data: {
							path: display(read.path),
							package: relative(root, directory),
							input: suggestion(read, root)
						}
					});
				}
			}
		};
	}
});
// src/plugin.ts
const plugin = definePlugin({
	meta: { name: "landmines" },
	rules: {
		"colocated-tests": colocatedTests,
		"declared-test-inputs": declaredTestInputs,
		"max-exports-per-module": maxExportsPerModule,
		"max-file-lines": maxFileLines,
		"max-files-per-directory": maxFilesPerDirectory,
		"no-clipboard-read-text": noClipboardReadText,
		"no-cold-import-in-test": noColdImportInTest,
		"no-cold-start-in-test": noColdStartInTest,
		"no-comments": noComments,
		"no-conditional-expect": noConditionalExpect,
		"no-elapsed-time-bound": noElapsedTimeBound,
		"no-explicit-return-types": noExplicitReturnTypes,
		"no-fixed-sleep": noFixedSleep,
		"no-flake-masking": noFlakeMasking,
		"no-github-scripts": noGithubScripts,
		"no-imported-mutation": noImportedMutation,
		"no-inline-hex-encoding": noInlineHexEncoding,
		"no-parameter-branch": noParameterBranch,
		"no-prefix-cluster": noPrefixCluster,
		"no-project-max-workers": noProjectMaxWorkers,
		"no-scripts-directory": noScriptsDirectory,
		"no-self-container-query": noSelfContainerQuery,
		"no-shared-signal": noSharedSignal,
		"no-silent-catch": noSilentCatch,
		"no-stale-render-assertion": noStaleRenderAssertion,
		"no-styling-class-assertion": noStylingClassAssertion,
		"no-test-doubles": noTestDoubles,
		"no-unsignaled-poll": noUnsignaledPoll,
		"package-exports": packageExports,
		"package-scripts": packageScriptsRule,
		"padding-between-statements": paddingBetweenStatements,
		"strict-msw": strictMsw,
		"test-dir-only-cross-functional": testDirOnlyCrossFunctional,
		"test-file-names": testFileNames
	}
});
export { plugin as default };
