import { describe, expect, it } from "vitest";
import { normalizarUsuario, usuarioParaEmail, validarUsuario } from "@/lib/usuario";

describe("usuário → e-mail técnico", () => {
  it("normaliza acentos, maiúsculas e espaços", () => {
    expect(normalizarUsuario("  Ítalo Souza ")).toBe("italo.souza");
    expect(normalizarUsuario("GIOVANA")).toBe("giovana");
    expect(normalizarUsuario("joão_pé-de.feijão")).toBe("joao_pe-de.feijao");
  });

  it("descarta caracteres inválidos", () => {
    expect(normalizarUsuario("igor@hip!")).toBe("igorhip");
  });

  it("valida tamanho", () => {
    expect(validarUsuario("ab")).toMatch(/pelo menos 3/);
    expect(validarUsuario("a".repeat(41))).toMatch(/no máximo 40/);
    expect(validarUsuario("bia")).toBeNull();
  });

  it("gera o e-mail no domínio configurado", () => {
    expect(usuarioParaEmail("Cristian", "usuarios.hip.local")).toBe("cristian@usuarios.hip.local");
  });
});
