import java.io.OutputStream;
import java.lang.classfile.ClassFile;
import java.lang.classfile.ClassTransform;
import java.lang.classfile.CodeBuilder;
import java.lang.classfile.CodeElement;
import java.lang.classfile.CodeTransform;
import java.lang.classfile.Instruction;
import java.lang.classfile.MethodModel;
import java.lang.classfile.MethodTransform;
import java.lang.classfile.TypeKind;
import java.lang.classfile.instruction.NewObjectInstruction;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.jar.JarFile;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** Copie d'`android.jar` dont les méthodes rendent une valeur vide au lieu de refuser de s'exécuter. */
public final class Mock {
  static final class Body implements CodeTransform {
    final TypeKind kind;
    boolean cut;
    Body(TypeKind kind) { this.kind = kind; }
    @Override public void accept(CodeBuilder b, CodeElement e) {
      if (!cut && e instanceof NewObjectInstruction n && n.className().asInternalName().equals("java/lang/RuntimeException")) {
        cut = true;
        switch (kind) { case VOID -> {} case LONG -> b.lconst_0(); case DOUBLE -> b.dconst_0(); case FLOAT -> b.fconst_0(); case REFERENCE -> b.aconst_null(); default -> b.iconst_0(); }
        b.return_(kind);
      }
      if (!cut || !(e instanceof Instruction)) b.with(e);
    }
  }
  public static void main(String[] a) throws Exception {
    ClassFile cf = ClassFile.of(ClassFile.StackMapsOption.DROP_STACK_MAPS, ClassFile.DebugElementsOption.DROP_DEBUG);
    ClassTransform t = (b, e) -> {
      if (e instanceof MethodModel m) b.transformMethod(m, MethodTransform.transformingCode(new Body(TypeKind.from(m.methodTypeSymbol().returnType()))));
      else b.with(e);
    };
    try (JarFile in = new JarFile(a[0]); OutputStream f = Files.newOutputStream(Path.of(a[1])); ZipOutputStream out = new ZipOutputStream(f)) {
      out.setLevel(1);
      for (var e : in.stream().filter((x) -> x.getName().startsWith("android/") && x.getName().endsWith(".class")).toList()) {
        out.putNextEntry(new ZipEntry(e.getName()));
        out.write(cf.transformClass(cf.parse(in.getInputStream(e).readAllBytes()), t));
      }
    }
  }
}
