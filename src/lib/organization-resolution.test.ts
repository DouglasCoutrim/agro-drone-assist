import { describe, expect, it } from "vitest";
import {
  carregandoOrganizacao,
  escolherEmpresaDoDono,
  mensagemEmpresaNaoIdentificada,
  resolverEmpresaId,
  resultadoAdminPlataforma,
} from "./organization-resolution";

describe("resolução da empresa do usuário", () => {
  it("perfil vinculado resolve na primeira camada", () => {
    const resolucao = resolverEmpresaId([{ fonte: "perfil", organizationId: "org-1" }]);
    expect(resolucao.organizationId).toBe("org-1");
    expect(resolucao.fonte).toBe("perfil");
  });

  it("falha de leitura no perfil cai para a RPC que a RLS usa", () => {
    const resolucao = resolverEmpresaId([
      { fonte: "perfil", organizationId: null, erro: true },
      { fonte: "rpc", organizationId: "org-1" },
    ]);
    expect(resolucao.organizationId).toBe("org-1");
    expect(resolucao.fonte).toBe("rpc");
    expect(resolucao.falhaLeitura).toBe(false);
  });

  it("perfil sem vínculo resolve pela empresa da qual a conta é dona", () => {
    const dono = escolherEmpresaDoDono([{ id: "org-agrotechnica" }]);
    const resolucao = resolverEmpresaId([
      { fonte: "perfil", organizationId: null },
      { fonte: "rpc", organizationId: null },
      { fonte: "dono", organizationId: dono.organizationId, ambiguo: dono.ambiguo },
    ]);
    expect(resolucao.organizationId).toBe("org-agrotechnica");
    expect(resolucao.fonte).toBe("dono");
  });

  it("dono de mais de uma empresa não escolhe sozinho", () => {
    const dono = escolherEmpresaDoDono([{ id: "org-1" }, { id: "org-2" }]);
    expect(dono.organizationId).toBeNull();
    expect(dono.ambiguo).toBe(true);
    const resolucao = resolverEmpresaId([
      { fonte: "perfil", organizationId: null },
      { fonte: "dono", organizationId: dono.organizationId, ambiguo: dono.ambiguo },
    ]);
    expect(resolucao.organizationId).toBeNull();
    expect(mensagemEmpresaNaoIdentificada(resolucao)).toContain("mais de uma empresa");
    expect(mensagemEmpresaNaoIdentificada(resolucao)).toContain("não foram apagados");
  });

  it("todas as camadas falhando é falha de leitura, não cadastro apagado", () => {
    const resolucao = resolverEmpresaId([
      { fonte: "perfil", organizationId: null, erro: true },
      { fonte: "rpc", organizationId: null, erro: true },
      { fonte: "dono", organizationId: null, erro: true },
    ]);
    expect(resolucao.organizationId).toBeNull();
    expect(resolucao.falhaLeitura).toBe(true);
    const mensagem = mensagemEmpresaNaoIdentificada(resolucao);
    expect(mensagem).toContain("falha de leitura");
    expect(mensagem).toContain("não foram apagados");
    expect(mensagem).not.toContain("Saia e entre");
  });

  it("sem vínculo nenhum diz que falta vincular, sem inventar erro", () => {
    const resolucao = resolverEmpresaId([
      { fonte: "perfil", organizationId: null },
      { fonte: "rpc", organizationId: null },
      { fonte: "dono", organizationId: null },
    ]);
    expect(resolucao.falhaLeitura).toBe(false);
    expect(mensagemEmpresaNaoIdentificada(resolucao)).toContain("não está vinculada");
  });

  it("erro na checagem de admin da plataforma não derruba a empresa", () => {
    const admin = resultadoAdminPlataforma(null, { message: "permission denied" });
    expect(admin.isPlatformAdmin).toBe(false);
    expect(admin.falhaLeitura).toBe(true);
    // A empresa resolve pelas camadas próprias, independente dessa falha.
    const resolucao = resolverEmpresaId([{ fonte: "perfil", organizationId: "org-1" }]);
    expect(resolucao.organizationId).toBe("org-1");
  });

  it("admin da plataforma com empresa vinculada mantém os dois", () => {
    const admin = resultadoAdminPlataforma(true, null);
    expect(admin.isPlatformAdmin).toBe(true);
    expect(admin.falhaLeitura).toBe(false);
  });

  it("sessão resolvendo é carregando, nunca sem empresa", () => {
    expect(carregandoOrganizacao({
      authLoading: true, userId: null, resolvedUserId: null, fetching: false, temResultadoUtil: false,
    })).toBe(true);
  });

  it("sem sessão depois de resolver não fica carregando para sempre", () => {
    expect(carregandoOrganizacao({
      authLoading: false, userId: null, resolvedUserId: null, fetching: false, temResultadoUtil: false,
    })).toBe(false);
  });

  it("usuário sem resultado ainda é carregando, não erro", () => {
    expect(carregandoOrganizacao({
      authLoading: false, userId: "u1", resolvedUserId: null, fetching: true, temResultadoUtil: false,
    })).toBe(true);
    expect(carregandoOrganizacao({
      authLoading: false, userId: "u1", resolvedUserId: "outro", fetching: false, temResultadoUtil: true,
    })).toBe(true);
  });

  it("nova tentativa depois de erro volta a carregando, sem piscar o erro", () => {
    expect(carregandoOrganizacao({
      authLoading: false, userId: "u1", resolvedUserId: "u1", fetching: true, temResultadoUtil: false,
    })).toBe(true);
  });

  it("recarga com empresa já identificada não volta a carregando", () => {
    expect(carregandoOrganizacao({
      authLoading: false, userId: "u1", resolvedUserId: "u1", fetching: true, temResultadoUtil: true,
    })).toBe(false);
    expect(carregandoOrganizacao({
      authLoading: false, userId: "u1", resolvedUserId: "u1", fetching: false, temResultadoUtil: false,
    })).toBe(false);
  });
});
